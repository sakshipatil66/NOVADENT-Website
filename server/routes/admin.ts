import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { Router, type NextFunction, type Request, type Response } from "express";
import {
  generateSessionToken,
  hashPassword,
  verifyPassword,
  verifySessionTokenFormat,
} from "../crypto.ts";
import {
  createNotification,
  getAllowedCorsOrigins,
  getClinicSettingsMap,
  getDb,
  getSupabaseClient,
  getUploadsDir,
  slugify,
  upsertPatientFromAppointment,
} from "../db.ts";
import { sendAppointmentStatusUpdateEmail } from "../email.ts";

const COOKIE_NAME = "novadent_admin_session";
const SESSION_TTL_HOURS = 12;

interface AdminIdentity {
  id: number;
  email: string;
  name: string;
  role: string;
  last_login_at: string | null;
}

interface AdminRequest extends Request {
  admin?: AdminIdentity;
  sessionId?: string;
}

const cleanLine = (value: unknown, max = 250) =>
  String(value ?? "")
    .replace(/[\r\n]+/g, " ")
    .trim()
    .slice(0, max);

const validEmail = (value: string) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

const normalizePhone = (value: unknown) =>
  String(value ?? "")
    .replace(/[\s().-]/g, "")
    .trim();

const isSafeImagePath = (value: string) => {
  if (!value) return true;
  if (/^(javascript|data|vbscript):/i.test(value.trim())) return false;
  return (
    value.startsWith("/images/") ||
    value.startsWith("/uploads/") ||
    /^doctor-\d+\.(jpg|jpeg|png|webp)$/i.test(value) ||
    /^https?:\/\//i.test(value)
  );
};

function parseCookies(header: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!header) return result;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) result[key] = decodeURIComponent(val);
  }
  return result;
}

function setSessionCookie(req: Request, res: Response, rawToken: string) {
  const isHttps =
    req.secure ||
    String(req.headers["x-forwarded-proto"] || "").toLowerCase() === "https";
  const maxAge = SESSION_TTL_HOURS * 3600;
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    "Path=/",
    "HttpOnly",
    `Max-Age=${maxAge}`,
  ];
  if (isHttps) {
    parts.push("Secure", "SameSite=None", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  res.setHeader("Set-Cookie", parts.join("; "));
}

function clearSessionCookie(req: Request, res: Response) {
  const isHttps =
    req.secure ||
    String(req.headers["x-forwarded-proto"] || "").toLowerCase() === "https";
  const parts = [`${COOKIE_NAME}=`, "Path=/", "HttpOnly", "Max-Age=0"];
  if (isHttps) {
    parts.push("Secure", "SameSite=None", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  res.setHeader("Set-Cookie", parts.join("; "));
}

function getTodayInIndia(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function csvCell(value: unknown): string {
  let str = String(value ?? "");
  // Prevent CSV formula injection
  if (/^[=+\-@\t\r]/.test(str)) {
    str = "'" + str;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

function requireAdmin(req: AdminRequest, res: Response, next: NextFunction) {
  const authHeader = String(req.headers.authorization || "");
  let rawToken = "";
  let usedCookie = false;

  if (authHeader.startsWith("Bearer ")) {
    rawToken = authHeader.slice(7).trim();
  } else {
    const cookies = parseCookies(req.headers.cookie);
    if (cookies[COOKIE_NAME]) {
      rawToken = cookies[COOKIE_NAME];
      usedCookie = true;
    }
  }

  if (!rawToken) {
    return res.status(401).json({ error: "Authentication required." });
  }

  // CSRF check for cookie-authenticated mutations
  if (usedCookie && !["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const requestedWith = String(req.headers["x-requested-with"] || "");
    const origin = String(req.headers.origin || "");
    const host = String(
      req.headers["x-forwarded-host"] || req.headers.host || ""
    );
    const allowedOrigins = getAllowedCorsOrigins();
    let originMatches = false;
    if (origin) {
      try {
        const normalizedOrigin = origin.replace(/\/+$/, "");
        originMatches =
          (Boolean(host) && new URL(origin).host === host) ||
          allowedOrigins.includes(normalizedOrigin);
      } catch {
        originMatches = false;
      }
    }
    if (requestedWith !== "XMLHttpRequest" && !originMatches) {
      return res.status(403).json({ error: "Forbidden request origin." });
    }
  }

  const tokenId = verifySessionTokenFormat(rawToken);
  if (!tokenId) {
    return res.status(401).json({ error: "Invalid or expired session." });
  }

  const db = getDb();
  const row = db
    .prepare(
      `SELECT s.id as session_id, s.expires_at,
              u.id, u.email, u.name, u.role, u.is_active, u.last_login_at
       FROM admin_sessions s
       JOIN admin_users u ON u.id = s.admin_id
       WHERE s.id = ? AND s.expires_at > datetime('now')`
    )
    .get(tokenId) as
    | (AdminIdentity & {
        session_id: string;
        expires_at: string;
        is_active: number;
      })
    | undefined;

  if (!row || !row.is_active) {
    return res.status(401).json({ error: "Session expired or unauthorized." });
  }

  req.admin = {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    last_login_at: row.last_login_at,
  };
  req.sessionId = row.session_id;
  next();
}

const router = Router();

/* ==================== AUTHENTICATION ==================== */

router.post("/auth/login", (req: Request, res: Response) => {
  const email = String(req.body?.email ?? "").trim().toLowerCase();
  const password = String(req.body?.password ?? "");

  if (!validEmail(email) || !password) {
    return res
      .status(400)
      .json({ error: "Please enter a valid email address and password." });
  }

  const db = getDb();
  const user = db
    .prepare(
      `SELECT id, email, name, role, password_hash, is_active, last_login_at
       FROM admin_users WHERE LOWER(email) = ? LIMIT 1`
    )
    .get(email) as
    | (AdminIdentity & { password_hash: string; is_active: number })
    | undefined;

  if (!user || !user.is_active || !verifyPassword(password, user.password_hash)) {
    return res
      .status(401)
      .json({ error: "Invalid email address or password." });
  }

  // Prune expired sessions
  db.prepare("DELETE FROM admin_sessions WHERE expires_at <= datetime('now')").run();

  const { tokenId, rawToken } = generateSessionToken();
  const expiresAt = new Date(
    Date.now() + SESSION_TTL_HOURS * 3600 * 1000
  )
    .toISOString()
    .replace("T", " ")
    .slice(0, 19);

  db.prepare(
    "INSERT INTO admin_sessions (id, admin_id, expires_at) VALUES (?, ?, ?)"
  ).run(tokenId, user.id, expiresAt);

  db.prepare(
    "UPDATE admin_users SET last_login_at = datetime('now'), updated_at = datetime('now') WHERE id = ?"
  ).run(user.id);

  setSessionCookie(req, res, rawToken);

  return res.json({
    token: rawToken,
    expiresAt,
    admin: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      last_login_at: new Date().toISOString(),
    },
  });
});

router.post("/auth/logout", requireAdmin, (req: AdminRequest, res: Response) => {
  const db = getDb();
  if (req.sessionId) {
    db.prepare("DELETE FROM admin_sessions WHERE id = ?").run(req.sessionId);
  }
  clearSessionCookie(req, res);
  res.json({ success: true });
});

router.get("/auth/session", (req: AdminRequest, res: Response) => {
  const authHeader = String(req.headers.authorization || "");
  let rawToken = "";
  if (authHeader.startsWith("Bearer ")) {
    rawToken = authHeader.slice(7).trim();
  } else {
    const cookies = parseCookies(req.headers.cookie);
    if (cookies[COOKIE_NAME]) rawToken = cookies[COOKIE_NAME];
  }
  if (!rawToken) {
    return res.json({ authenticated: false, admin: null });
  }
  const tokenId = verifySessionTokenFormat(rawToken);
  if (!tokenId) {
    return res.json({ authenticated: false, admin: null });
  }
  const db = getDb();
  const row = db
    .prepare(
      `SELECT u.id, u.email, u.name, u.role, u.is_active, u.last_login_at
       FROM admin_sessions s
       JOIN admin_users u ON u.id = s.admin_id
       WHERE s.id = ? AND s.expires_at > datetime('now')`
    )
    .get(tokenId) as (AdminIdentity & { is_active: number }) | undefined;
  if (!row || !row.is_active) {
    return res.json({ authenticated: false, admin: null });
  }
  return res.json({
    authenticated: true,
    admin: {
      id: row.id,
      email: row.email,
      name: row.name,
      role: row.role,
      last_login_at: row.last_login_at,
    },
  });
});

router.get("/auth/me", requireAdmin, (req: AdminRequest, res: Response) => {
  res.json({ admin: req.admin });
});

router.post(
  "/auth/change-password",
  requireAdmin,
  (req: AdminRequest, res: Response) => {
    const currentPassword = String(req.body?.currentPassword ?? "");
    const newPassword = String(req.body?.newPassword ?? "");

    if (!currentPassword || !newPassword) {
      return res
        .status(400)
        .json({ error: "Current password and new password are required." });
    }

    if (newPassword.length < 8 || newPassword.length > 128) {
      return res.status(400).json({
        error: "New password must be between 8 and 128 characters.",
      });
    }

    const db = getDb();
    const user = db
      .prepare("SELECT id, password_hash FROM admin_users WHERE id = ?")
      .get(req.admin!.id) as { id: number; password_hash: string } | undefined;

    if (!user || !verifyPassword(currentPassword, user.password_hash)) {
      return res.status(400).json({ error: "Current password is incorrect." });
    }

    const nextHash = hashPassword(newPassword);
    db.prepare(
      "UPDATE admin_users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?"
    ).run(nextHash, user.id);

    // Revoke other active sessions so old tokens cannot persist
    if (req.sessionId) {
      db.prepare(
        "DELETE FROM admin_sessions WHERE admin_id = ? AND id != ?"
      ).run(user.id, req.sessionId);
    }

    res.json({
      success: true,
      message: "Password updated securely.",
    });
  }
);

/* All routes below require admin authentication */
router.use(requireAdmin);

/* ==================== OVERVIEW ANALYTICS ==================== */

router.get("/overview", (_req: AdminRequest, res: Response) => {
  const db = getDb();
  const today = getTodayInIndia();

  const apptCounts = db
    .prepare(
      `SELECT
         COUNT(*) as total,
         SUM(CASE WHEN appointment_date = ? THEN 1 ELSE 0 END) as today,
         SUM(CASE WHEN status = 'Pending' THEN 1 ELSE 0 END) as pending,
         SUM(CASE WHEN status = 'Confirmed' THEN 1 ELSE 0 END) as confirmed,
         SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) as completed,
         SUM(CASE WHEN status = 'Cancelled' THEN 1 ELSE 0 END) as cancelled
       FROM appointments`
    )
    .get(today) as Record<string, number | null>;

  const totalPatients = (
    db.prepare("SELECT COUNT(*) as c FROM patients").get() as { c: number }
  ).c;
  const totalDoctors = (
    db.prepare("SELECT COUNT(*) as c FROM doctors").get() as { c: number }
  ).c;
  const totalInquiries = (
    db.prepare("SELECT COUNT(*) as c FROM contact_inquiries").get() as {
      c: number;
    }
  ).c;
  const totalReviews = (
    db.prepare("SELECT COUNT(*) as c FROM reviews").get() as { c: number }
  ).c;
  const unreadNotifications = (
    db
      .prepare("SELECT COUNT(*) as c FROM notifications WHERE is_read = 0")
      .get() as { c: number }
  ).c;

  // Weekly trend: last 7 days including today
  const weeklyTrend: Array<{ label: string; date: string; count: number }> = [];
  for (let i = 6; i >= 0; i--) {
    const d = addDays(today, -i);
    const row = db
      .prepare(
        "SELECT COUNT(*) as c FROM appointments WHERE appointment_date = ?"
      )
      .get(d) as { c: number };
    const dt = new Date(`${d}T12:00:00Z`);
    const label = dt.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
    });
    weeklyTrend.push({ label, date: d, count: row.c });
  }

  // Monthly trend: last 6 months
  const monthlyTrend: Array<{ label: string; month: string; count: number }> =
    [];
  const baseDate = new Date(`${today}T12:00:00Z`);
  for (let i = 5; i >= 0; i--) {
    const d = new Date(
      Date.UTC(baseDate.getUTCFullYear(), baseDate.getUTCMonth() - i, 1)
    );
    const monthKey = d.toISOString().slice(0, 7);
    const row = db
      .prepare(
        "SELECT COUNT(*) as c FROM appointments WHERE substr(appointment_date, 1, 7) = ?"
      )
      .get(monthKey) as { c: number };
    const label = d.toLocaleDateString("en-IN", {
      month: "short",
      year: "2-digit",
    });
    monthlyTrend.push({ label, month: monthKey, count: row.c });
  }

  const recentAppointments = db
    .prepare(
      `SELECT id, appointment_id, patient_name, email, phone, service, doctor,
              appointment_date, appointment_time, status, created_at
       FROM appointments
       ORDER BY id DESC
       LIMIT 6`
    )
    .all();

  const upcomingAppointments = db
    .prepare(
      `SELECT id, appointment_id, patient_name, email, phone, service, doctor,
              appointment_date, appointment_time, status
       FROM appointments
       WHERE appointment_date >= ? AND status IN ('Pending', 'Confirmed')
       ORDER BY appointment_date ASC, appointment_time ASC
       LIMIT 6`
    )
    .all(today);

  const recentInquiries = db
    .prepare(
      `SELECT id, inquiry_code, name, email, phone, subject, status, created_at
       FROM contact_inquiries
       ORDER BY id DESC
       LIMIT 5`
    )
    .all();

  res.json({
    stats: {
      totalAppointments: Number(apptCounts.total || 0),
      todaysAppointments: Number(apptCounts.today || 0),
      pendingAppointments: Number(apptCounts.pending || 0),
      confirmedAppointments: Number(apptCounts.confirmed || 0),
      completedAppointments: Number(apptCounts.completed || 0),
      cancelledAppointments: Number(apptCounts.cancelled || 0),
      totalPatients,
      totalDoctors,
      totalInquiries,
      totalReviews,
      unreadNotifications,
    },
    weeklyTrend,
    monthlyTrend,
    statusDistribution: [
      { status: "Pending", count: Number(apptCounts.pending || 0) },
      { status: "Confirmed", count: Number(apptCounts.confirmed || 0) },
      { status: "Completed", count: Number(apptCounts.completed || 0) },
      { status: "Cancelled", count: Number(apptCounts.cancelled || 0) },
    ],
    recentAppointments,
    upcomingAppointments,
    recentInquiries,
  });
});

/* ==================== APPOINTMENTS ==================== */

const VALID_APPOINTMENT_STATUSES = [
  "Pending",
  "Confirmed",
  "Completed",
  "Cancelled",
];

router.get("/appointments", (req: AdminRequest, res: Response) => {
  const db = getDb();
  const q = String(req.query.q ?? "").trim().toLowerCase();
  const status = String(req.query.status ?? "").trim();
  const doctor = String(req.query.doctor ?? "").trim();
  const service = String(req.query.service ?? "").trim();
  const dateFrom = String(req.query.dateFrom ?? "").trim();
  const dateTo = String(req.query.dateTo ?? "").trim();
  const sortBy = String(req.query.sortBy ?? "created_at");
  const sortDir =
    String(req.query.sortDir ?? "desc").toLowerCase() === "asc" ? "ASC" : "DESC";

  const where: string[] = [];
  const params: (string | number)[] = [];

  if (q) {
    where.push(
      "(LOWER(patient_name) LIKE ? OR LOWER(email) LIKE ? OR LOWER(phone) LIKE ? OR LOWER(appointment_id) LIKE ?)"
    );
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  if (status && status !== "All") {
    where.push("status = ?");
    params.push(status);
  }
  if (doctor && doctor !== "All") {
    where.push("doctor = ?");
    params.push(doctor);
  }
  if (service && service !== "All") {
    where.push("service = ?");
    params.push(service);
  }
  if (dateFrom) {
    where.push("appointment_date >= ?");
    params.push(dateFrom);
  }
  if (dateTo) {
    where.push("appointment_date <= ?");
    params.push(dateTo);
  }

  const allowedSorts: Record<string, string> = {
    appointment_date: "appointment_date",
    patient_name: "patient_name",
    status: "status",
    created_at: "id",
  };
  const orderCol = allowedSorts[sortBy] || "id";
  const whereClause = where.length ? `WHERE ${where.join(" AND ")}` : "";

  const rows = db
    .prepare(
      `SELECT id, appointment_id, patient_id, patient_name, phone, email, service,
              doctor, appointment_date, appointment_time, message, status, source,
              created_at, updated_at
       FROM appointments
       ${whereClause}
       ORDER BY ${orderCol} ${sortDir}, id DESC`
    )
    .all(...params);

  res.json({ appointments: rows });
});

router.get("/appointments/export", (req: AdminRequest, res: Response) => {
  const db = getDb();
  const status = String(req.query.status ?? "").trim();
  const rows = (
    status && status !== "All"
      ? db
          .prepare(
            "SELECT * FROM appointments WHERE status = ? ORDER BY appointment_date DESC, id DESC"
          )
          .all(status)
      : db
          .prepare(
            "SELECT * FROM appointments ORDER BY appointment_date DESC, id DESC"
          )
          .all()
  ) as Array<Record<string, unknown>>;

  const headers = [
    "appointment_id",
    "patient_name",
    "email",
    "phone",
    "service",
    "doctor",
    "appointment_date",
    "appointment_time",
    "status",
    "message",
    "source",
    "created_at",
  ];
  const lines = [
    headers.join(","),
    ...rows.map((r) => headers.map((h) => csvCell(r[h])).join(",")),
  ];

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader(
    "Content-Disposition",
    'attachment; filename="novadent-appointments.csv"'
  );
  res.send("\uFEFF" + lines.join("\r\n"));
});

router.post("/appointments", (req: AdminRequest, res: Response) => {
  const b = req.body || {};
  const name = cleanLine(b.patient_name ?? b.name, 100);
  const email = String(b.email ?? "").trim().toLowerCase();
  const phone = normalizePhone(b.phone);
  const service = cleanLine(b.service, 120);
  const doctor = cleanLine(b.doctor || "Any available doctor", 150);
  const date = String(b.appointment_date ?? b.date ?? "").trim();
  const time = cleanLine(b.appointment_time ?? b.time, 80);
  const status = VALID_APPOINTMENT_STATUSES.includes(b.status)
    ? b.status
    : "Confirmed";
  const message = String(b.message ?? "").trim().slice(0, 1000);

  if (!name || !validEmail(email) || !phone || !service || !date || !time) {
    return res.status(400).json({
      error: "Name, valid email, phone, service, date, and time are required.",
    });
  }

  const db = getDb();
  const dup = db
    .prepare(
      `SELECT id FROM appointments
       WHERE (LOWER(email) = ? OR phone = ?)
         AND appointment_date = ? AND appointment_time = ? AND LOWER(service) = LOWER(?)
         AND status IN ('Pending', 'Confirmed') LIMIT 1`
    )
    .get(email, phone, date, time, service);

  if (dup) {
    return res.status(409).json({
      error: "An active appointment already exists for this slot.",
    });
  }

  const appointmentId = `NOVA-${Date.now()}`;
  const patientId = upsertPatientFromAppointment({ name, email, phone });

  const info = db
    .prepare(
      `INSERT INTO appointments (
        appointment_id, patient_id, patient_name, phone, email, service,
        doctor, appointment_date, appointment_time, message, status, source
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Admin')`
    )
    .run(
      appointmentId,
      patientId,
      name,
      phone,
      email,
      service,
      doctor,
      date,
      time,
      message || null,
      status
    );

  createNotification({
    type: "appointment",
    title: "Manual appointment added",
    message: `${name} scheduled for ${service} on ${date} at ${time} (${status}).`,
    referenceType: "appointment",
    referenceId: appointmentId,
  });

  const created = db
    .prepare("SELECT * FROM appointments WHERE id = ?")
    .get(Number(info.lastInsertRowid));

  res.status(201).json({ appointment: created });
});

router.patch("/appointments/:id", async (req: AdminRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "Invalid appointment ID." });
  }

  const db = getDb();
  const existing = db
    .prepare("SELECT * FROM appointments WHERE id = ?")
    .get(id) as Record<string, unknown> | undefined;

  if (!existing) {
    return res.status(404).json({ error: "Appointment not found." });
  }

  const b = req.body || {};
  const nextStatus =
    b.status !== undefined
      ? VALID_APPOINTMENT_STATUSES.includes(b.status)
        ? String(b.status)
        : null
      : String(existing.status);

  if (!nextStatus) {
    return res.status(400).json({ error: "Invalid status." });
  }

  const nextDate =
    b.appointment_date !== undefined
      ? String(b.appointment_date).trim()
      : String(existing.appointment_date);
  const nextTime =
    b.appointment_time !== undefined
      ? cleanLine(b.appointment_time, 80)
      : String(existing.appointment_time);
  const nextDoctor =
    b.doctor !== undefined
      ? cleanLine(b.doctor, 150)
      : String(existing.doctor);
  const nextService =
    b.service !== undefined
      ? cleanLine(b.service, 120)
      : String(existing.service);
  const nextMessage =
    b.message !== undefined
      ? String(b.message ?? "").trim().slice(0, 1000)
      : (existing.message as string | null);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDate) || !nextTime) {
    return res.status(400).json({ error: "Valid date and time are required." });
  }

  db.prepare(
    `UPDATE appointments
     SET status = ?, appointment_date = ?, appointment_time = ?, doctor = ?,
         service = ?, message = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(nextStatus, nextDate, nextTime, nextDoctor, nextService, nextMessage, id);

  const updated = db
    .prepare("SELECT * FROM appointments WHERE id = ?")
    .get(id) as Record<string, unknown>;

  const statusChanged = nextStatus !== existing.status;
  const rescheduled =
    nextDate !== existing.appointment_date ||
    nextTime !== existing.appointment_time;

  if (statusChanged || rescheduled) {
    createNotification({
      type: "status_update",
      title: rescheduled
        ? "Appointment rescheduled"
        : `Appointment ${nextStatus.toLowerCase()}`,
      message: `${existing.patient_name} (${existing.appointment_id}) is now ${nextStatus} · ${nextDate} ${nextTime}.`,
      referenceType: "appointment",
      referenceId: String(existing.appointment_id),
    });

    const settings = getClinicSettingsMap();
    if (settings.emailOnStatusUpdate !== "false" && b.notifyPatient === true) {
      await sendAppointmentStatusUpdateEmail({
        appointment_id: String(updated.appointment_id),
        patient_name: String(updated.patient_name),
        email: String(updated.email),
        service: String(updated.service),
        doctor: String(updated.doctor),
        appointment_date: String(updated.appointment_date),
        appointment_time: String(updated.appointment_time),
        status: String(updated.status),
      });
    }
  }

  res.json({ appointment: updated });
});

router.delete("/appointments/:id", (req: AdminRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "Invalid appointment ID." });
  }

  const db = getDb();
  const info = db.prepare("DELETE FROM appointments WHERE id = ?").run(id);
  if (info.changes === 0) {
    return res.status(404).json({ error: "Appointment not found." });
  }
  res.json({ success: true });
});

/* ==================== PATIENTS ==================== */

router.get("/patients", (req: AdminRequest, res: Response) => {
  const db = getDb();
  const q = String(req.query.q ?? "").trim().toLowerCase();
  const filter = String(req.query.filter ?? "all").trim();

  let where = "";
  const params: string[] = [];
  if (q) {
    where =
      "WHERE (LOWER(p.name) LIKE ? OR LOWER(p.email) LIKE ? OR LOWER(p.phone) LIKE ? OR LOWER(p.patient_code) LIKE ?)";
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }

  const rows = db
    .prepare(
      `SELECT p.*,
              (SELECT COUNT(*) FROM appointments a WHERE a.patient_id = p.id OR LOWER(a.email) = LOWER(p.email)) as appointment_count,
              (SELECT MAX(a.appointment_date) FROM appointments a WHERE a.patient_id = p.id OR LOWER(a.email) = LOWER(p.email)) as last_visit,
              (SELECT GROUP_CONCAT(DISTINCT a.service) FROM appointments a WHERE (a.patient_id = p.id OR LOWER(a.email) = LOWER(p.email)) AND a.status = 'Completed') as completed_treatments
       FROM patients p
       ${where}
       ORDER BY p.id DESC`
    )
    .all(...params) as Array<Record<string, unknown>>;

  const filtered =
    filter === "with_appointments"
      ? rows.filter((r) => Number(r.appointment_count || 0) > 0)
      : filter === "completed_care"
        ? rows.filter((r) => Boolean(r.completed_treatments))
        : rows;

  res.json({ patients: filtered });
});

router.get("/patients/:id", (req: AdminRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "Invalid patient ID." });
  }

  const db = getDb();
  const patient = db
    .prepare("SELECT * FROM patients WHERE id = ?")
    .get(id) as Record<string, unknown> | undefined;

  if (!patient) {
    return res.status(404).json({ error: "Patient not found." });
  }

  const appointments = db
    .prepare(
      `SELECT id, appointment_id, service, doctor, appointment_date, appointment_time, status, message, created_at
       FROM appointments
       WHERE patient_id = ? OR LOWER(email) = LOWER(?)
       ORDER BY appointment_date DESC, id DESC`
    )
    .all(id, String(patient.email || ""));

  res.json({ patient, appointments });
});

router.post("/patients", (req: AdminRequest, res: Response) => {
  const b = req.body || {};
  const name = cleanLine(b.name, 100);
  const email = String(b.email ?? "").trim().toLowerCase();
  const phone = normalizePhone(b.phone);
  const dateOfBirth = cleanLine(b.date_of_birth, 30);
  const gender = cleanLine(b.gender, 30);
  const address = cleanLine(b.address, 250);
  const notes = String(b.notes ?? "").trim().slice(0, 1000);

  if (!name || !validEmail(email) || !phone) {
    return res
      .status(400)
      .json({ error: "Name, valid email, and phone are required." });
  }

  const db = getDb();
  const existing = db
    .prepare("SELECT id FROM patients WHERE LOWER(email) = ? OR phone = ? LIMIT 1")
    .get(email, phone);
  if (existing) {
    return res
      .status(409)
      .json({ error: "A patient with this email or phone already exists." });
  }

  const maxRow = db
    .prepare("SELECT COALESCE(MAX(id), 0) as maxId FROM patients")
    .get() as { maxId: number };
  const patientCode = `PT-${String(maxRow.maxId + 1001).padStart(4, "0")}`;

  const info = db
    .prepare(
      `INSERT INTO patients (patient_code, name, email, phone, date_of_birth, gender, address, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      patientCode,
      name,
      email,
      phone,
      dateOfBirth || null,
      gender || null,
      address || null,
      notes || null
    );

  const created = db
    .prepare("SELECT * FROM patients WHERE id = ?")
    .get(Number(info.lastInsertRowid));
  res.status(201).json({ patient: created });
});

router.patch("/patients/:id", (req: AdminRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "Invalid patient ID." });
  }

  const db = getDb();
  const existing = db
    .prepare("SELECT * FROM patients WHERE id = ?")
    .get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    return res.status(404).json({ error: "Patient not found." });
  }

  const b = req.body || {};
  const name = cleanLine(b.name ?? existing.name, 100);
  const email = String(b.email ?? existing.email ?? "")
    .trim()
    .toLowerCase();
  const phone = normalizePhone(b.phone ?? existing.phone);
  const dateOfBirth = cleanLine(
    b.date_of_birth !== undefined ? b.date_of_birth : existing.date_of_birth,
    30
  );
  const gender = cleanLine(
    b.gender !== undefined ? b.gender : existing.gender,
    30
  );
  const address = cleanLine(
    b.address !== undefined ? b.address : existing.address,
    250
  );
  const notes =
    b.notes !== undefined
      ? String(b.notes ?? "").trim().slice(0, 1000)
      : (existing.notes as string | null);

  if (!name || !validEmail(email) || !phone) {
    return res
      .status(400)
      .json({ error: "Name, valid email, and phone are required." });
  }

  db.prepare(
    `UPDATE patients
     SET name = ?, email = ?, phone = ?, date_of_birth = ?, gender = ?,
         address = ?, notes = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    name,
    email,
    phone,
    dateOfBirth || null,
    gender || null,
    address || null,
    notes || null,
    id
  );

  const updated = db.prepare("SELECT * FROM patients WHERE id = ?").get(id);
  res.json({ patient: updated });
});

router.delete("/patients/:id", (req: AdminRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "Invalid patient ID." });
  }
  const db = getDb();
  const info = db.prepare("DELETE FROM patients WHERE id = ?").run(id);
  if (info.changes === 0) {
    return res.status(404).json({ error: "Patient not found." });
  }
  res.json({ success: true });
});

/* ==================== DOCTORS ==================== */

router.get("/doctors", (_req: AdminRequest, res: Response) => {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM doctors ORDER BY sort_order ASC, id ASC")
    .all() as Array<Record<string, unknown>>;

  res.json({
    doctors: rows.map((r) => ({
      ...r,
      specialties: JSON.parse(String(r.specialties || "[]")),
      is_active: Boolean(r.is_active),
    })),
  });
});

router.post("/doctors", (req: AdminRequest, res: Response) => {
  const b = req.body || {};
  const name = cleanLine(b.name, 120);
  const role = cleanLine(b.role, 120);
  const qualification = cleanLine(b.qualification, 150);
  const experience = cleanLine(b.experience, 80);
  const image = cleanLine(b.image || "doctor-01.jpg", 300);
  const description = String(b.description ?? "").trim().slice(0, 600);
  const specialties = Array.isArray(b.specialties)
    ? b.specialties.map((s: unknown) => cleanLine(s, 60)).filter(Boolean)
    : String(b.specialties ?? "")
        .split(",")
        .map((s) => cleanLine(s, 60))
        .filter(Boolean);
  const workingDays = cleanLine(b.working_days || "Monday – Saturday", 100);
  const timings = cleanLine(b.timings || "10:00 AM – 7:00 PM", 100);
  const availabilityStatus = cleanLine(b.availability_status || "Available", 40);
  const isActive = b.is_active === false ? 0 : 1;

  if (!name || !role || !qualification || !experience) {
    return res.status(400).json({
      error: "Name, specialization/role, qualification, and experience are required.",
    });
  }
  if (!isSafeImagePath(image)) {
    return res.status(400).json({ error: "Invalid image path." });
  }

  const db = getDb();
  let slug = slugify(name) || `doctor-${Date.now()}`;
  const slugConflict = db
    .prepare("SELECT id FROM doctors WHERE slug = ?")
    .get(slug);
  if (slugConflict) slug = `${slug}-${Date.now()}`;

  const maxSort = (
    db
      .prepare("SELECT COALESCE(MAX(sort_order), 0) as m FROM doctors")
      .get() as { m: number }
  ).m;

  const info = db
    .prepare(
      `INSERT INTO doctors (
        slug, name, role, qualification, experience, image, description,
        specialties, working_days, timings, availability_status, is_active, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      slug,
      name,
      role,
      qualification,
      experience,
      image,
      description,
      JSON.stringify(specialties),
      workingDays,
      timings,
      availabilityStatus,
      isActive,
      maxSort + 1
    );

  const created = db
    .prepare("SELECT * FROM doctors WHERE id = ?")
    .get(Number(info.lastInsertRowid)) as Record<string, unknown>;

  res.status(201).json({
    doctor: {
      ...created,
      specialties: JSON.parse(String(created.specialties || "[]")),
      is_active: Boolean(created.is_active),
    },
  });
});

router.patch("/doctors/:id", (req: AdminRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "Invalid doctor ID." });
  }

  const db = getDb();
  const existing = db
    .prepare("SELECT * FROM doctors WHERE id = ?")
    .get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    return res.status(404).json({ error: "Doctor not found." });
  }

  const b = req.body || {};
  const name = cleanLine(b.name ?? existing.name, 120);
  const role = cleanLine(b.role ?? existing.role, 120);
  const qualification = cleanLine(b.qualification ?? existing.qualification, 150);
  const experience = cleanLine(b.experience ?? existing.experience, 80);
  const image = cleanLine(b.image ?? existing.image, 300);
  const description =
    b.description !== undefined
      ? String(b.description ?? "").trim().slice(0, 600)
      : String(existing.description);
  const specialties =
    b.specialties !== undefined
      ? Array.isArray(b.specialties)
        ? b.specialties.map((s: unknown) => cleanLine(s, 60)).filter(Boolean)
        : String(b.specialties ?? "")
            .split(",")
            .map((s) => cleanLine(s, 60))
            .filter(Boolean)
      : JSON.parse(String(existing.specialties || "[]"));
  const workingDays = cleanLine(
    b.working_days ?? existing.working_days,
    100
  );
  const timings = cleanLine(b.timings ?? existing.timings, 100);
  const availabilityStatus = cleanLine(
    b.availability_status ?? existing.availability_status,
    40
  );
  const isActive =
    b.is_active !== undefined ? (b.is_active ? 1 : 0) : Number(existing.is_active);

  if (!name || !role || !isSafeImagePath(image)) {
    return res.status(400).json({ error: "Invalid doctor profile fields." });
  }

  db.prepare(
    `UPDATE doctors
     SET name = ?, role = ?, qualification = ?, experience = ?, image = ?,
         description = ?, specialties = ?, working_days = ?, timings = ?,
         availability_status = ?, is_active = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    name,
    role,
    qualification,
    experience,
    image,
    description,
    JSON.stringify(specialties),
    workingDays,
    timings,
    availabilityStatus,
    isActive,
    id
  );

  const updated = db
    .prepare("SELECT * FROM doctors WHERE id = ?")
    .get(id) as Record<string, unknown>;

  res.json({
    doctor: {
      ...updated,
      specialties: JSON.parse(String(updated.specialties || "[]")),
      is_active: Boolean(updated.is_active),
    },
  });
});

router.delete("/doctors/:id", (req: AdminRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "Invalid doctor ID." });
  }
  const db = getDb();
  const info = db.prepare("DELETE FROM doctors WHERE id = ?").run(id);
  if (info.changes === 0) {
    return res.status(404).json({ error: "Doctor not found." });
  }
  res.json({ success: true });
});

/* ==================== SERVICES & TREATMENTS ==================== */

router.get("/services", (_req: AdminRequest, res: Response) => {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM services ORDER BY sort_order ASC, id ASC")
    .all() as Array<Record<string, unknown>>;

  res.json({
    services: rows.map((r) => ({
      ...r,
      tags: JSON.parse(String(r.tags || "[]")),
      is_published: Boolean(r.is_published),
    })),
  });
});

router.post("/services", (req: AdminRequest, res: Response) => {
  const b = req.body || {};
  const title = cleanLine(b.title, 120);
  const category = cleanLine(b.category || "GENERAL CARE", 80).toUpperCase();
  const duration = cleanLine(b.duration || "30–45 MIN", 60);
  const price = cleanLine(b.price || "Price on consultation", 80);
  const image = cleanLine(b.image || "/images/gallery/gallery-01.jpg", 300);
  const imageAlt = cleanLine(b.image_alt || title, 150);
  const description = String(b.description ?? "").trim().slice(0, 600);
  const tags = Array.isArray(b.tags)
    ? b.tags.map((t: unknown) => cleanLine(t, 50)).filter(Boolean)
    : String(b.tags ?? "")
        .split(",")
        .map((t) => cleanLine(t, 50))
        .filter(Boolean);
  const isPublished = b.is_published === false ? 0 : 1;

  if (!title || !description || !isSafeImagePath(image)) {
    return res
      .status(400)
      .json({ error: "Title, description, and a valid image path are required." });
  }

  const db = getDb();
  let slug = slugify(title) || `service-${Date.now()}`;
  const conflict = db
    .prepare("SELECT id FROM services WHERE slug = ?")
    .get(slug);
  if (conflict) slug = `${slug}-${Date.now()}`;

  const maxSort = (
    db
      .prepare("SELECT COALESCE(MAX(sort_order), 0) as m FROM services")
      .get() as { m: number }
  ).m;
  const numStr = String(maxSort + 1).padStart(2, "0");

  const info = db
    .prepare(
      `INSERT INTO services (
        slug, number, title, category, duration, price, image, image_alt,
        description, tags, is_published, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      slug,
      numStr,
      title,
      category,
      duration,
      price,
      image,
      imageAlt,
      description,
      JSON.stringify(tags),
      isPublished,
      maxSort + 1
    );

  const created = db
    .prepare("SELECT * FROM services WHERE id = ?")
    .get(Number(info.lastInsertRowid)) as Record<string, unknown>;

  res.status(201).json({
    service: {
      ...created,
      tags: JSON.parse(String(created.tags || "[]")),
      is_published: Boolean(created.is_published),
    },
  });
});

router.patch("/services/:id", (req: AdminRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "Invalid service ID." });
  }

  const db = getDb();
  const existing = db
    .prepare("SELECT * FROM services WHERE id = ?")
    .get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    return res.status(404).json({ error: "Service not found." });
  }

  const b = req.body || {};
  const title = cleanLine(b.title ?? existing.title, 120);
  const category = cleanLine(b.category ?? existing.category, 80).toUpperCase();
  const duration = cleanLine(b.duration ?? existing.duration, 60);
  const price = cleanLine(b.price ?? existing.price, 80);
  const image = cleanLine(b.image ?? existing.image, 300);
  const imageAlt = cleanLine(b.image_alt ?? existing.image_alt ?? title, 150);
  const description =
    b.description !== undefined
      ? String(b.description ?? "").trim().slice(0, 600)
      : String(existing.description);
  const tags =
    b.tags !== undefined
      ? Array.isArray(b.tags)
        ? b.tags.map((t: unknown) => cleanLine(t, 50)).filter(Boolean)
        : String(b.tags ?? "")
            .split(",")
            .map((t) => cleanLine(t, 50))
            .filter(Boolean)
      : JSON.parse(String(existing.tags || "[]"));
  const isPublished =
    b.is_published !== undefined
      ? b.is_published
        ? 1
        : 0
      : Number(existing.is_published);

  if (!title || !description || !isSafeImagePath(image)) {
    return res.status(400).json({ error: "Invalid service update data." });
  }

  db.prepare(
    `UPDATE services
     SET title = ?, category = ?, duration = ?, price = ?, image = ?,
         image_alt = ?, description = ?, tags = ?, is_published = ?,
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    title,
    category,
    duration,
    price,
    image,
    imageAlt,
    description,
    JSON.stringify(tags),
    isPublished,
    id
  );

  const updated = db
    .prepare("SELECT * FROM services WHERE id = ?")
    .get(id) as Record<string, unknown>;

  res.json({
    service: {
      ...updated,
      tags: JSON.parse(String(updated.tags || "[]")),
      is_published: Boolean(updated.is_published),
    },
  });
});

router.delete("/services/:id", (req: AdminRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "Invalid service ID." });
  }
  const db = getDb();
  const info = db.prepare("DELETE FROM services WHERE id = ?").run(id);
  if (info.changes === 0) {
    return res.status(404).json({ error: "Service not found." });
  }
  res.json({ success: true });
});

/* ==================== SECURE IMAGE UPLOAD ==================== */

function detectImageExtension(buf: Buffer): "jpg" | "png" | "webp" | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  // PNG: 89 50 4E 47
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return "png";
  }
  // WEBP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "webp";
  }
  return null;
}

router.post("/upload", (req: AdminRequest, res: Response) => {
  const folder = req.body?.folder === "services" ? "services" : "doctors";
  const dataUrl = String(req.body?.dataUrl ?? "");
  const match = dataUrl.match(
    /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/
  );
  if (!match) {
    return res.status(400).json({
      error: "Please upload a valid JPG, PNG, or WebP image.",
    });
  }

  const buffer = Buffer.from(match[2], "base64");
  if (buffer.length === 0 || buffer.length > 3 * 1024 * 1024) {
    return res.status(400).json({
      error: "Image size must be under 3 MB.",
    });
  }

  const ext = detectImageExtension(buffer);
  if (!ext) {
    return res.status(400).json({
      error: "Unsupported or corrupted image file.",
    });
  }

  const targetDir = path.resolve(getUploadsDir(), folder);
  fs.mkdirSync(targetDir, { recursive: true });

  const fileName = `${crypto.randomUUID()}.${ext}`;
  const resolvedFile = path.resolve(targetDir, fileName);
  if (!resolvedFile.startsWith(targetDir + path.sep)) {
    return res.status(400).json({ error: "Invalid destination path." });
  }

  fs.writeFileSync(resolvedFile, buffer);
  res.status(201).json({
    url: `/uploads/${folder}/${fileName}`,
  });
});

/* ==================== CONTACT INQUIRIES ==================== */

const VALID_INQUIRY_STATUSES = ["New", "Read", "In Progress", "Resolved"];

router.get("/inquiries", (req: AdminRequest, res: Response) => {
  const db = getDb();
  const q = String(req.query.q ?? "").trim().toLowerCase();
  const status = String(req.query.status ?? "").trim();

  const where: string[] = [];
  const params: string[] = [];
  if (q) {
    where.push(
      "(LOWER(name) LIKE ? OR LOWER(email) LIKE ? OR LOWER(phone) LIKE ? OR LOWER(subject) LIKE ?)"
    );
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  if (status && status !== "All") {
    where.push("status = ?");
    params.push(status);
  }

  const rows = db
    .prepare(
      `SELECT * FROM contact_inquiries
       ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
       ORDER BY id DESC`
    )
    .all(...params);

  res.json({ inquiries: rows });
});

router.patch("/inquiries/:id", (req: AdminRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "Invalid inquiry ID." });
  }

  const db = getDb();
  const existing = db
    .prepare("SELECT * FROM contact_inquiries WHERE id = ?")
    .get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    return res.status(404).json({ error: "Inquiry not found." });
  }

  const b = req.body || {};
  const nextStatus =
    b.status !== undefined
      ? VALID_INQUIRY_STATUSES.includes(b.status)
        ? String(b.status)
        : null
      : String(existing.status);

  if (!nextStatus) {
    return res.status(400).json({ error: "Invalid inquiry status." });
  }

  const adminNotes =
    b.admin_notes !== undefined
      ? String(b.admin_notes ?? "").trim().slice(0, 1000)
      : (existing.admin_notes as string | null);

  db.prepare(
    `UPDATE contact_inquiries
     SET status = ?, admin_notes = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(nextStatus, adminNotes, id);

  if (nextStatus !== existing.status) {
    createNotification({
      type: "inquiry",
      title: "Inquiry status updated",
      message: `${existing.name} (${existing.inquiry_code}) marked as ${nextStatus}.`,
      referenceType: "inquiry",
      referenceId: String(existing.inquiry_code),
    });
  }

  const updated = db
    .prepare("SELECT * FROM contact_inquiries WHERE id = ?")
    .get(id);
  res.json({ inquiry: updated });
});

router.delete("/inquiries/:id", (req: AdminRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "Invalid inquiry ID." });
  }
  const db = getDb();
  const info = db
    .prepare("DELETE FROM contact_inquiries WHERE id = ?")
    .run(id);
  if (info.changes === 0) {
    return res.status(404).json({ error: "Inquiry not found." });
  }
  res.json({ success: true });
});

/* ==================== REVIEWS ==================== */

const VALID_REVIEW_STATUSES = ["Pending", "Approved", "Rejected"];

router.get("/reviews", (req: AdminRequest, res: Response) => {
  const db = getDb();
  const status = String(req.query.status ?? "").trim();
  const rows = (
    status && status !== "All"
      ? db
          .prepare("SELECT * FROM reviews WHERE status = ? ORDER BY id DESC")
          .all(status)
      : db.prepare("SELECT * FROM reviews ORDER BY id DESC").all()
  ) as Array<Record<string, unknown>>;

  res.json({
    reviews: rows.map((r) => ({ ...r, is_published: Boolean(r.is_published) })),
  });
});

router.post("/reviews", (req: AdminRequest, res: Response) => {
  const b = req.body || {};
  const patientName = cleanLine(b.patient_name, 100);
  const treatment = cleanLine(b.treatment || "Dental Care", 120);
  const rating = Number(b.rating ?? 5);
  const quote = String(b.quote ?? "").trim().slice(0, 1000);
  const status = VALID_REVIEW_STATUSES.includes(b.status)
    ? b.status
    : "Approved";
  const isPublished = b.is_published === false ? 0 : status === "Approved" ? 1 : 0;

  if (!patientName || !quote || !Number.isInteger(rating) || rating < 1 || rating > 5) {
    return res.status(400).json({
      error: "Patient name, quote, and a rating between 1 and 5 are required.",
    });
  }

  const db = getDb();
  const info = db
    .prepare(
      `INSERT INTO reviews (patient_name, treatment, rating, quote, status, is_published)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(patientName, treatment, rating, quote, status, isPublished);

  const created = db
    .prepare("SELECT * FROM reviews WHERE id = ?")
    .get(Number(info.lastInsertRowid)) as Record<string, unknown>;

  res.status(201).json({
    review: { ...created, is_published: Boolean(created.is_published) },
  });
});

router.patch("/reviews/:id", (req: AdminRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "Invalid review ID." });
  }

  const db = getDb();
  const existing = db
    .prepare("SELECT * FROM reviews WHERE id = ?")
    .get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    return res.status(404).json({ error: "Review not found." });
  }

  const b = req.body || {};
  const patientName = cleanLine(b.patient_name ?? existing.patient_name, 100);
  const treatment = cleanLine(b.treatment ?? existing.treatment, 120);
  const rating =
    b.rating !== undefined ? Number(b.rating) : Number(existing.rating);
  const quote =
    b.quote !== undefined
      ? String(b.quote ?? "").trim().slice(0, 1000)
      : String(existing.quote);
  const status =
    b.status !== undefined
      ? VALID_REVIEW_STATUSES.includes(b.status)
        ? String(b.status)
        : null
      : String(existing.status);

  if (!status || !patientName || !quote || !Number.isInteger(rating) || rating < 1 || rating > 5) {
    return res.status(400).json({ error: "Invalid review update fields." });
  }

  let isPublished =
    b.is_published !== undefined
      ? b.is_published
        ? 1
        : 0
      : Number(existing.is_published);
  if (status !== "Approved") {
    isPublished = 0;
  }

  db.prepare(
    `UPDATE reviews
     SET patient_name = ?, treatment = ?, rating = ?, quote = ?, status = ?,
         is_published = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(patientName, treatment, rating, quote, status, isPublished, id);

  const updated = db
    .prepare("SELECT * FROM reviews WHERE id = ?")
    .get(id) as Record<string, unknown>;
  res.json({
    review: { ...updated, is_published: Boolean(updated.is_published) },
  });
});

router.delete("/reviews/:id", (req: AdminRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "Invalid review ID." });
  }
  const db = getDb();
  const info = db.prepare("DELETE FROM reviews WHERE id = ?").run(id);
  if (info.changes === 0) {
    return res.status(404).json({ error: "Review not found." });
  }
  res.json({ success: true });
});

/* ==================== NOTIFICATIONS ==================== */

router.get("/notifications", (_req: AdminRequest, res: Response) => {
  const db = getDb();
  const today = getTodayInIndia();
  const settings = getClinicSettingsMap();
  const leadDays = Math.max(0, Math.min(7, Number(settings.reminderLeadDays || 1)));
  const reminderCutoff = addDays(today, leadDays);

  const items = db
    .prepare("SELECT * FROM notifications ORDER BY id DESC LIMIT 100")
    .all() as Array<Record<string, unknown>>;

  const upcomingReminders = db
    .prepare(
      `SELECT id, appointment_id, patient_name, service, doctor, appointment_date, appointment_time, status
       FROM appointments
       WHERE appointment_date >= ? AND appointment_date <= ?
         AND status IN ('Pending', 'Confirmed')
       ORDER BY appointment_date ASC, appointment_time ASC`
    )
    .all(today, reminderCutoff);

  res.json({
    notifications: items.map((n) => ({ ...n, is_read: Boolean(n.is_read) })),
    upcomingReminders,
  });
});

router.patch("/notifications/:id/read", (req: AdminRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "Invalid notification ID." });
  }
  const db = getDb();
  db.prepare("UPDATE notifications SET is_read = 1 WHERE id = ?").run(id);
  res.json({ success: true });
});

router.post("/notifications/read-all", (_req: AdminRequest, res: Response) => {
  const db = getDb();
  db.prepare("UPDATE notifications SET is_read = 1 WHERE is_read = 0").run();
  res.json({ success: true });
});

router.delete("/notifications/:id", (req: AdminRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "Invalid notification ID." });
  }
  const db = getDb();
  db.prepare("DELETE FROM notifications WHERE id = ?").run(id);
  res.json({ success: true });
});

/* ==================== REPORTS & ANALYTICS ==================== */

router.get("/reports", (req: AdminRequest, res: Response) => {
  const db = getDb();
  const from = String(req.query.from ?? "").trim();
  const to = String(req.query.to ?? "").trim();

  const where: string[] = [];
  const params: string[] = [];
  if (from) {
    where.push("appointment_date >= ?");
    params.push(from);
  }
  if (to) {
    where.push("appointment_date <= ?");
    params.push(to);
  }
  const w = where.length ? `WHERE ${where.join(" AND ")}` : "";

  const daily = db
    .prepare(
      `SELECT appointment_date as period,
              COUNT(*) as total,
              SUM(CASE WHEN status = 'Confirmed' THEN 1 ELSE 0 END) as confirmed,
              SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) as completed,
              SUM(CASE WHEN status = 'Pending' THEN 1 ELSE 0 END) as pending,
              SUM(CASE WHEN status = 'Cancelled' THEN 1 ELSE 0 END) as cancelled
       FROM appointments ${w}
       GROUP BY appointment_date
       ORDER BY appointment_date DESC
       LIMIT 31`
    )
    .all(...params);

  const weekly = db
    .prepare(
      `SELECT strftime('%Y-W%W', appointment_date) as period,
              COUNT(*) as total,
              SUM(CASE WHEN status = 'Confirmed' THEN 1 ELSE 0 END) as confirmed,
              SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) as completed,
              SUM(CASE WHEN status = 'Cancelled' THEN 1 ELSE 0 END) as cancelled
       FROM appointments ${w}
       GROUP BY strftime('%Y-W%W', appointment_date)
       ORDER BY period DESC
       LIMIT 16`
    )
    .all(...params);

  const monthly = db
    .prepare(
      `SELECT substr(appointment_date, 1, 7) as period,
              COUNT(*) as total,
              SUM(CASE WHEN status = 'Confirmed' THEN 1 ELSE 0 END) as confirmed,
              SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) as completed,
              SUM(CASE WHEN status = 'Cancelled' THEN 1 ELSE 0 END) as cancelled
       FROM appointments ${w}
       GROUP BY substr(appointment_date, 1, 7)
       ORDER BY period DESC
       LIMIT 12`
    )
    .all(...params);

  const byStatus = db
    .prepare(
      `SELECT status, COUNT(*) as count
       FROM appointments ${w}
       GROUP BY status
       ORDER BY count DESC`
    )
    .all(...params);

  const byDoctor = db
    .prepare(
      `SELECT doctor, COUNT(*) as total,
              SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) as completed,
              SUM(CASE WHEN status = 'Confirmed' THEN 1 ELSE 0 END) as confirmed
       FROM appointments ${w}
       GROUP BY doctor
       ORDER BY total DESC`
    )
    .all(...params);

  const byService = db
    .prepare(
      `SELECT service, COUNT(*) as total,
              SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) as completed
       FROM appointments ${w}
       GROUP BY service
       ORDER BY total DESC`
    )
    .all(...params);

  const patientWhere: string[] = [];
  const patientParams: string[] = [];
  if (from) {
    patientWhere.push("date(created_at) >= ?");
    patientParams.push(from);
  }
  if (to) {
    patientWhere.push("date(created_at) <= ?");
    patientParams.push(to);
  }
  const pw = patientWhere.length ? `WHERE ${patientWhere.join(" AND ")}` : "";

  const patientRegistrations = db
    .prepare(
      `SELECT date(created_at) as date, COUNT(*) as count
       FROM patients ${pw}
       GROUP BY date(created_at)
       ORDER BY date DESC
       LIMIT 30`
    )
    .all(...patientParams);

  res.json({
    daily,
    weekly,
    monthly,
    byStatus,
    byDoctor,
    byService,
    patientRegistrations,
  });
});

router.get("/reports/export", (req: AdminRequest, res: Response) => {
  const db = getDb();
  const type = String(req.query.type ?? "daily");
  const from = String(req.query.from ?? "").trim();
  const to = String(req.query.to ?? "").trim();

  const where: string[] = [];
  const params: string[] = [];
  if (from) {
    where.push("appointment_date >= ?");
    params.push(from);
  }
  if (to) {
    where.push("appointment_date <= ?");
    params.push(to);
  }
  const w = where.length ? `WHERE ${where.join(" AND ")}` : "";

  let rows: Array<Record<string, unknown>> = [];
  if (type === "doctor") {
    rows = db
      .prepare(
        `SELECT doctor, COUNT(*) as total,
                SUM(CASE WHEN status = 'Confirmed' THEN 1 ELSE 0 END) as confirmed,
                SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) as completed,
                SUM(CASE WHEN status = 'Cancelled' THEN 1 ELSE 0 END) as cancelled
         FROM appointments ${w} GROUP BY doctor ORDER BY total DESC`
      )
      .all(...params) as Array<Record<string, unknown>>;
  } else if (type === "service") {
    rows = db
      .prepare(
        `SELECT service, COUNT(*) as total,
                SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) as completed
         FROM appointments ${w} GROUP BY service ORDER BY total DESC`
      )
      .all(...params) as Array<Record<string, unknown>>;
  } else if (type === "patients") {
    rows = db
      .prepare(
        "SELECT patient_code, name, email, phone, gender, date_of_birth, created_at FROM patients ORDER BY id DESC"
      )
      .all() as Array<Record<string, unknown>>;
  } else {
    rows = db
      .prepare(
        `SELECT appointment_date as date, COUNT(*) as total,
                SUM(CASE WHEN status = 'Pending' THEN 1 ELSE 0 END) as pending,
                SUM(CASE WHEN status = 'Confirmed' THEN 1 ELSE 0 END) as confirmed,
                SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) as completed,
                SUM(CASE WHEN status = 'Cancelled' THEN 1 ELSE 0 END) as cancelled
         FROM appointments ${w} GROUP BY appointment_date ORDER BY appointment_date DESC`
      )
      .all(...params) as Array<Record<string, unknown>>;
  }

  const headers = rows.length ? Object.keys(rows[0]) : ["info"];
  const lines = [
    headers.join(","),
    ...(rows.length
      ? rows.map((r) => headers.map((h) => csvCell(r[h])).join(","))
      : [csvCell("No records in selected range")]),
  ];

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="novadent-report-${type.replace(/[^a-z0-9_-]/gi, "")}.csv"`
  );
  res.send("\uFEFF" + lines.join("\r\n"));
});

/* ==================== SETTINGS ==================== */

router.get("/settings", (req: AdminRequest, res: Response) => {
  const settings = getClinicSettingsMap();
  const integrationStatus = {
    resendConfigured: Boolean(
      process.env.RESEND_API_KEY &&
        process.env.APPOINTMENT_FROM_EMAIL &&
        process.env.APPOINTMENT_TO_EMAIL
    ),
    supabaseConfigured: Boolean(getSupabaseClient()),
  };
  res.json({
    admin: req.admin,
    settings,
    integrationStatus,
  });
});

router.patch("/settings", (req: AdminRequest, res: Response) => {
  const db = getDb();
  const b = req.body || {};

  if (b.admin && typeof b.admin === "object") {
    const nextName = cleanLine(b.admin.name, 100);
    const nextEmail = String(b.admin.email ?? "").trim().toLowerCase();
    if (!nextName || !validEmail(nextEmail)) {
      return res
        .status(400)
        .json({ error: "Valid administrator name and email are required." });
    }
    const emailConflict = db
      .prepare("SELECT id FROM admin_users WHERE LOWER(email) = ? AND id != ?")
      .get(nextEmail, req.admin!.id);
    if (emailConflict) {
      return res
        .status(409)
        .json({ error: "Another administrator already uses this email." });
    }
    db.prepare(
      "UPDATE admin_users SET name = ?, email = ?, updated_at = datetime('now') WHERE id = ?"
    ).run(nextName, nextEmail, req.admin!.id);
  }

  if (b.settings && typeof b.settings === "object") {
    const allowedKeys = [
      "clinicName",
      "tagline",
      "phone",
      "whatsappNumber",
      "email",
      "address",
      "workingHours",
      "appointmentSlots",
      "confirmationNotice",
      "emailOnNewAppointment",
      "emailOnStatusUpdate",
      "notifyOnInquiry",
      "notifyOnReview",
      "reminderLeadDays",
    ];
    const upsert = db.prepare(
      `INSERT INTO clinic_settings (setting_key, setting_value, updated_at)
       VALUES (?, ?, datetime('now'))
       ON CONFLICT(setting_key) DO UPDATE SET
         setting_value = excluded.setting_value,
         updated_at = datetime('now')`
    );
    for (const key of allowedKeys) {
      if (b.settings[key] !== undefined) {
        upsert.run(key, String(b.settings[key]).trim().slice(0, 600));
      }
    }
  }

  const updatedAdmin = db
    .prepare(
      "SELECT id, email, name, role, last_login_at FROM admin_users WHERE id = ?"
    )
    .get(req.admin!.id);

  res.json({
    admin: updatedAdmin,
    settings: getClinicSettingsMap(),
    message: "Settings saved successfully.",
  });
});

export default router;
