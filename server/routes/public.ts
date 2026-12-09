import { Router, type Request, type Response } from "express";
import {
  createNotification,
  getClinicSettingsMap,
  getDb,
  getSupabaseClient,
  upsertPatientFromAppointment,
} from "../db.ts";
import { sendAppointmentNotifications } from "../email.ts";

const router = Router();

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

const isValidPhone = (value: string) =>
  /^\+[1-9]\d{7,14}$/.test(value);

function getTodayInIndia(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export async function handleCreateAppointment(req: Request, res: Response) {
  const data = req.body;

  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return res.status(400).json({
      success: false,
      requestAccepted: false,
      message: "Invalid appointment request.",
    });
  }

  const name = cleanLine(data.name, 100);
  const email = String(data.email ?? "").trim().toLowerCase();
  const phone = normalizePhone(data.phone);
  const doctor = cleanLine(data.doctor || "Any available doctor", 150);
  const service = cleanLine(data.service, 120);
  const date = String(data.date ?? "").trim();
  const time = cleanLine(data.time, 80);
  const message = String(data.message ?? "").trim().slice(0, 1000);

  if (
    !name ||
    name.length > 100 ||
    !validEmail(email) ||
    email.length > 150 ||
    !isValidPhone(phone) ||
    !service ||
    !date ||
    !time
  ) {
    return res.status(400).json({
      success: false,
      requestAccepted: false,
      message:
        "Enter your name, valid email, phone number with country code, service, date and time.",
    });
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({
      success: false,
      requestAccepted: false,
      message: "Choose a valid appointment date.",
    });
  }

  const requestedDate = new Date(`${date}T00:00:00.000Z`);
  if (
    Number.isNaN(requestedDate.getTime()) ||
    requestedDate.toISOString().slice(0, 10) !== date
  ) {
    return res.status(400).json({
      success: false,
      requestAccepted: false,
      message: "Choose a valid appointment date.",
    });
  }

  if (date < getTodayInIndia()) {
    return res.status(400).json({
      success: false,
      requestAccepted: false,
      message: "Choose today or a future appointment date.",
    });
  }

  const db = getDb();

  // Prevent duplicate active appointment submissions
  const duplicate = db
    .prepare(
      `SELECT appointment_id FROM appointments
       WHERE (LOWER(email) = ? OR phone = ?)
         AND appointment_date = ?
         AND appointment_time = ?
         AND LOWER(service) = LOWER(?)
         AND status IN ('Pending', 'Confirmed')
       LIMIT 1`
    )
    .get(email, phone, date, time, service) as
    | { appointment_id: string }
    | undefined;

  if (duplicate) {
    return res.status(409).json({
      success: false,
      requestAccepted: false,
      message:
        "An active appointment request with these details already exists. Our team will contact you shortly.",
    });
  }

  const appointmentId = `NOVA-${Date.now()}`;
  const patientId = upsertPatientFromAppointment({ name, email, phone });

  db.prepare(
    `INSERT INTO appointments (
      appointment_id, patient_id, patient_name, phone, email, service,
      doctor, appointment_date, appointment_time, message, status, source
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', 'Website')`
  ).run(
    appointmentId,
    patientId,
    name,
    phone,
    email,
    service,
    doctor,
    date,
    time,
    message || null
  );

  // Sync to Supabase when valid credentials are configured
  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      const { error } = await supabase.from("appointments").insert({
        appointment_id: appointmentId,
        patient_name: name,
        phone,
        email,
        service,
        doctor,
        appointment_date: date,
        appointment_time: time,
        message: message || null,
        status: "Pending",
      });
      if (error) {
        console.warn("Supabase appointment sync warning:", error.message);
      }
    } catch (syncErr) {
      console.warn("Supabase appointment sync skipped:", syncErr);
    }
  }

  createNotification({
    type: "appointment",
    title: "New appointment request",
    message: `${name} requested ${service} on ${date} at ${time}.`,
    referenceType: "appointment",
    referenceId: appointmentId,
  });

  const settings = getClinicSettingsMap();
  let notifications: Record<string, unknown> = {
    clinicEmailAccepted: false,
    patientEmailAccepted: false,
    error: "Email notifications are disabled or not configured.",
  };

  if (settings.emailOnNewAppointment !== "false") {
    notifications = await sendAppointmentNotifications({
      appointment_id: appointmentId,
      patient_name: name,
      email,
      phone,
      service,
      doctor,
      appointment_date: date,
      appointment_time: time,
      message,
    });
  }

  return res.status(200).json({
    success: true,
    requestAccepted: true,
    appointmentId,
    message:
      "Your appointment request has been received. The team will contact you to confirm availability.",
    notifications,
  });
}

router.post("/appointments", handleCreateAppointment);

router.get("/public/doctors", (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, slug, name, role, qualification, experience, image, description,
              specialties, working_days, timings, availability_status, sort_order
       FROM doctors
       WHERE is_active = 1
       ORDER BY sort_order ASC, id ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const doctors = rows.map((row, idx) => ({
    ...row,
    number: String(idx + 1).padStart(2, "0"),
    specialties: JSON.parse(String(row.specialties || "[]")),
  }));

  res.json({ doctors });
});

router.get("/public/services", (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, slug, number, title, category, duration, price, image, image_alt,
              description, tags, sort_order
       FROM services
       WHERE is_published = 1
       ORDER BY sort_order ASC, id ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const services = rows.map((row, idx) => ({
    ...row,
    number: String(idx + 1).padStart(2, "0"),
    tags: JSON.parse(String(row.tags || "[]")),
  }));

  res.json({ services });
});

router.get("/public/reviews", (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, patient_name, treatment, rating, quote, created_at
       FROM reviews
       WHERE status = 'Approved' AND is_published = 1
       ORDER BY id DESC`
    )
    .all() as Array<{
    id: number;
    patient_name: string;
    treatment: string;
    rating: number;
    quote: string;
    created_at: string;
  }>;

  const reviews = rows.map((r) => ({
    id: r.id,
    name: r.patient_name,
    treatment: r.treatment,
    rating: r.rating,
    quote: r.quote,
    initials: r.patient_name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || "")
      .join(""),
    createdAt: r.created_at,
  }));

  res.json({ reviews });
});

router.post("/public/reviews", (req, res) => {
  const data = req.body;
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return res.status(400).json({ error: "Invalid review submission." });
  }
  const name = cleanLine(data.name, 100);
  const treatment = cleanLine(data.treatment || "Dental Care", 120);
  const quote = String(data.quote ?? "").trim().slice(0, 1000);
  const rating = Number(data.rating);

  if (!name || !quote || !Number.isInteger(rating) || rating < 1 || rating > 5) {
    return res.status(400).json({
      error: "Provide your name, a rating between 1 and 5, and your review.",
    });
  }

  const db = getDb();
  const result = db
    .prepare(
      `INSERT INTO reviews (patient_name, treatment, rating, quote, status, is_published)
       VALUES (?, ?, ?, ?, 'Pending', 0)`
    )
    .run(name, treatment, rating, quote);

  const settings = getClinicSettingsMap();
  if (settings.notifyOnReview !== "false") {
    createNotification({
      type: "review",
      title: "New patient review submitted",
      message: `${name} submitted a ${rating}-star review for ${treatment}.`,
      referenceType: "review",
      referenceId: String(result.lastInsertRowid),
    });
  }

  res.status(201).json({
    success: true,
    message: "Thank you for sharing your review. It will appear after clinic moderation.",
  });
});

router.post("/public/contact", (req, res) => {
  const data = req.body;
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return res.status(400).json({ error: "Invalid contact inquiry." });
  }

  const name = cleanLine(data.name, 100);
  const email = String(data.email ?? "").trim().toLowerCase().slice(0, 150);
  const phone = normalizePhone(data.phone);
  const subject = cleanLine(data.subject, 150);
  const message = String(data.message ?? "").trim().slice(0, 2000);

  if (!name || !isValidPhone(phone) || !subject || !message) {
    return res.status(400).json({
      error: "Please provide name, valid phone with country code, subject, and message.",
    });
  }

  if (email && !validEmail(email)) {
    return res.status(400).json({ error: "Please provide a valid email address." });
  }

  const db = getDb();
  const inquiryCode = `INQ-${Date.now()}`;

  db.prepare(
    `INSERT INTO contact_inquiries (inquiry_code, name, email, phone, subject, message, status)
     VALUES (?, ?, ?, ?, ?, ?, 'New')`
  ).run(inquiryCode, name, email || null, phone, subject, message);

  const settings = getClinicSettingsMap();
  if (settings.notifyOnInquiry !== "false") {
    createNotification({
      type: "inquiry",
      title: "New contact inquiry",
      message: `${name}: ${subject}`,
      referenceType: "inquiry",
      referenceId: inquiryCode,
    });
  }

  res.status(201).json({ success: true, inquiryCode });
});

router.get("/public/settings", (_req, res) => {
  const s = getClinicSettingsMap();
  res.json({
    clinicName: s.clinicName || "NOVADENT Dental Care",
    tagline: s.tagline || "",
    phone: s.phone || "+91 90000 12345",
    whatsappNumber: s.whatsappNumber || "919000012345",
    email: s.email || "info@novadentcare.com",
    address: s.address || "Kharadi, Pune, Maharashtra, India",
    workingHours: s.workingHours || "Monday – Sunday · 10:00 AM – 7:00 PM",
    appointmentSlots: (
      s.appointmentSlots ||
      "10:00 AM, 11:00 AM, 12:00 PM, 02:00 PM, 03:00 PM, 04:00 PM, 05:00 PM"
    )
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean),
  });
});

router.get("/health", (_req, res) => {
  const db = getDb();
  db.prepare("SELECT 1").get();
  res.json({ ok: true, service: "novadent-api", database: "sqlite" });
});

export default router;
