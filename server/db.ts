import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createClient } from "@supabase/supabase-js";
import { hashPassword } from "./crypto.ts";

const DATA_DIR = process.env.NOVADENT_DATA_DIR?.trim()
  ? path.resolve(process.env.NOVADENT_DATA_DIR.trim())
  : path.resolve(process.cwd(), ".novadent-data");
const DB_PATH = path.join(DATA_DIR, "novadent.db");

export function getUploadsDir(): string {
  const customUploads = String(process.env.NOVADENT_UPLOADS_DIR || "").trim();
  if (customUploads) {
    return path.resolve(customUploads);
  }
  if (process.env.NOVADENT_DATA_DIR?.trim()) {
    return path.join(DATA_DIR, "uploads");
  }
  return path.resolve(process.cwd(), "public", "uploads");
}

export function getAllowedCorsOrigins(): string[] {
  const raw = [
    process.env.CORS_ALLOWED_ORIGINS || "",
    process.env.FRONTEND_URL || "",
  ]
    .filter(Boolean)
    .join(",");

  const origins = new Set<string>();
  for (const item of raw.split(",")) {
    const clean = item.trim().replace(/\/+$/, "");
    if (!clean || clean === "*") continue;
    if (/^https?:\/\/[^/\s]+$/i.test(clean)) {
      origins.add(clean);
    }
  }
  return Array.from(origins);
}

// Pre-hashed initial administrator credential (never stores plaintext in code)
const INITIAL_ADMIN_EMAIL = "sakshibpatil66@gmail.com";
const INITIAL_ADMIN_SCRYPT_HASH =
  "scrypt$707edbd1d13a864f2f9c3c56418c653b$763b97447e5cc054b947380412393febc31da2583e68e68663d1cc2bd7c5f8f4f1425af9c327da9405a94d4e4bd435b348cab94fbbcf9d7caa69d44575e78dda";

let dbInstance: DatabaseSync | null = null;

export function getSupabaseClient() {
  const url = String(process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = String(process.env.SUPABASE_SECRET_KEY || "").trim();
  if (!/^https?:\/\/.+/i.test(url) || !key) return null;
  try {
    return createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  } catch {
    return null;
  }
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");

  db.exec(`
    CREATE TABLE IF NOT EXISTS admin_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL DEFAULT 'Clinic Administrator',
      role TEXT NOT NULL DEFAULT 'Administrator',
      password_hash TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      last_login_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_sessions (
      id TEXT PRIMARY KEY,
      admin_id INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (admin_id) REFERENCES admin_users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS patients (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      date_of_birth TEXT,
      gender TEXT,
      address TEXT,
      notes TEXT,
      is_test INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS doctors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      qualification TEXT NOT NULL,
      experience TEXT NOT NULL,
      image TEXT NOT NULL DEFAULT 'doctor-01.jpg',
      description TEXT NOT NULL,
      specialties TEXT NOT NULL DEFAULT '[]',
      working_days TEXT NOT NULL DEFAULT 'Monday - Saturday',
      timings TEXT NOT NULL DEFAULT '10:00 AM - 7:00 PM',
      availability_status TEXT NOT NULL DEFAULT 'Available',
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS services (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      number TEXT NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      duration TEXT NOT NULL,
      price TEXT NOT NULL,
      image TEXT NOT NULL,
      image_alt TEXT NOT NULL,
      description TEXT NOT NULL,
      tags TEXT NOT NULL DEFAULT '[]',
      is_published INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS appointments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      appointment_id TEXT NOT NULL UNIQUE,
      patient_id INTEGER,
      patient_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL,
      service TEXT NOT NULL,
      doctor TEXT NOT NULL DEFAULT 'Any available doctor',
      appointment_date TEXT NOT NULL,
      appointment_time TEXT NOT NULL,
      message TEXT,
      status TEXT NOT NULL DEFAULT 'Pending',
      source TEXT NOT NULL DEFAULT 'Website',
      is_test INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS contact_inquiries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      inquiry_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      email TEXT,
      phone TEXT NOT NULL,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'New',
      admin_notes TEXT,
      is_test INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_name TEXT NOT NULL,
      treatment TEXT NOT NULL,
      rating INTEGER NOT NULL DEFAULT 5,
      quote TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Pending',
      is_published INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      reference_type TEXT,
      reference_id TEXT,
      is_read INTEGER NOT NULL DEFAULT 0,
      is_test INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS clinic_settings (
      setting_key TEXT PRIMARY KEY,
      setting_value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  ensureIsTestColumns(db);
  seedInitialData(db);
  dbInstance = db;
  return db;
}

function ensureIsTestColumns(db: DatabaseSync) {
  const tables = ["patients", "appointments", "contact_inquiries", "notifications"];
  for (const table of tables) {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === "is_test")) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN is_test INTEGER NOT NULL DEFAULT 0;`);
    }
  }
}

function getTodayInIndiaDate(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function offsetIsoDate(isoDate: string, deltaDays: number): string {
  const d = new Date(`${isoDate}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

function seedInitialData(db: DatabaseSync) {
  // 1. Admin account initialization
  const envEmail = String(process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  const envPassword = String(process.env.ADMIN_PASSWORD || "");

  if (envEmail && envPassword) {
    const existingEnvAdmin = db
      .prepare("SELECT id FROM admin_users WHERE email = ?")
      .get(envEmail) as { id: number } | undefined;
    const hash = hashPassword(envPassword);
    if (existingEnvAdmin) {
      db.prepare(
        "UPDATE admin_users SET password_hash = ?, is_active = 1, updated_at = datetime('now') WHERE id = ?"
      ).run(hash, existingEnvAdmin.id);
    } else {
      db.prepare(
        "INSERT INTO admin_users (email, name, role, password_hash, is_active) VALUES (?, ?, ?, ?, 1)"
      ).run(envEmail, "NOVADENT Administrator", "Administrator", hash);
    }
  } else {
    const adminCount = (
      db.prepare("SELECT COUNT(*) as count FROM admin_users").get() as { count: number }
    ).count;
    if (adminCount === 0) {
      db.prepare(
        "INSERT INTO admin_users (email, name, role, password_hash, is_active) VALUES (?, ?, ?, ?, 1)"
      ).run(
        INITIAL_ADMIN_EMAIL,
        "Dr. Sakshi Patil",
        "Administrator",
        INITIAL_ADMIN_SCRYPT_HASH
      );
    }
  }

  // 2. Seed existing NOVADENT doctors (from public Doctors.jsx)
  const doctorCount = (
    db.prepare("SELECT COUNT(*) as count FROM doctors").get() as { count: number }
  ).count;
  if (doctorCount === 0) {
    const initialDoctors = [
      {
        slug: "dr-rohan-mehta",
        name: "Dr. Rohan Mehta",
        role: "Lead Dental Surgeon",
        qualification: "Advanced Dental Care",
        experience: "12+ Years",
        image: "doctor-01.jpg",
        description:
          "Focused on comprehensive dental care, patient comfort, and personalised treatment planning.",
        specialties: JSON.stringify(["General Dentistry", "Smile Care"]),
        working_days: "Monday – Sunday",
        timings: "10:00 AM – 7:00 PM",
        availability_status: "Available",
        sort_order: 1,
      },
      {
        slug: "dr-ananya-sharma",
        name: "Dr. Ananya Sharma",
        role: "Cosmetic Dental Specialist",
        qualification: "Cosmetic & Smile Dentistry",
        experience: "10+ Years",
        image: "doctor-02.jpg",
        description:
          "Dedicated to creating confident smiles through thoughtful cosmetic dentistry and individual care.",
        specialties: JSON.stringify(["Smile Design", "Cosmetic Dentistry"]),
        working_days: "Monday – Sunday",
        timings: "10:00 AM – 7:00 PM",
        availability_status: "Available",
        sort_order: 2,
      },
      {
        slug: "dr-priya-deshmukh",
        name: "Dr. Priya Deshmukh",
        role: "Orthodontic Consultant",
        qualification: "Orthodontic Care",
        experience: "Experienced Specialist",
        image: "doctor-03.jpg",
        description:
          "Helps patients explore personalised options for tooth alignment and a healthier-looking smile.",
        specialties: JSON.stringify(["Braces", "Tooth Alignment"]),
        working_days: "Monday – Sunday",
        timings: "10:00 AM – 7:00 PM",
        availability_status: "Available",
        sort_order: 3,
      },
      {
        slug: "dr-arjun-kulkarni",
        name: "Dr. Arjun Kulkarni",
        role: "Implant & Oral Care Specialist",
        qualification: "Dental Implant Care",
        experience: "Experienced Specialist",
        image: "doctor-04.jpg",
        description:
          "Supports patients through carefully planned restorative and implant-related dental treatments.",
        specialties: JSON.stringify(["Dental Implants", "Restorative Care"]),
        working_days: "Monday – Sunday",
        timings: "10:00 AM – 7:00 PM",
        availability_status: "Available",
        sort_order: 4,
      },
      {
        slug: "dr-neha-patil",
        name: "Dr. Neha Patil",
        role: "Periodontic Specialist",
        qualification: "Gum Health & Care",
        experience: "Experienced Specialist",
        image: "doctor-05.jpg",
        description:
          "Emphasises gum health, preventive care, and treatment plans tailored to individual needs.",
        specialties: JSON.stringify(["Gum Care", "Preventive Dentistry"]),
        working_days: "Monday – Sunday",
        timings: "10:00 AM – 7:00 PM",
        availability_status: "Available",
        sort_order: 5,
      },
      {
        slug: "dr-aditya-joshi",
        name: "Dr. Aditya Joshi",
        role: "Endodontic Specialist",
        qualification: "Root Canal Care",
        experience: "Experienced Specialist",
        image: "doctor-06.jpg",
        description:
          "Provides focused dental care for preserving natural teeth and supporting long-term oral health.",
        specialties: JSON.stringify(["Root Canal Care", "Tooth Preservation"]),
        working_days: "Monday – Sunday",
        timings: "10:00 AM – 7:00 PM",
        availability_status: "Available",
        sort_order: 6,
      },
    ];

    const insertDoc = db.prepare(`
      INSERT INTO doctors (
        slug, name, role, qualification, experience, image, description,
        specialties, working_days, timings, availability_status, is_active, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);
    for (const d of initialDoctors) {
      insertDoc.run(
        d.slug,
        d.name,
        d.role,
        d.qualification,
        d.experience,
        d.image,
        d.description,
        d.specialties,
        d.working_days,
        d.timings,
        d.availability_status,
        d.sort_order
      );
    }
  } else {
    // Align untouched seeded doctor rows with the verified published clinic hours
    db.prepare(`
      UPDATE doctors
      SET working_days = 'Monday – Sunday',
          timings = '10:00 AM – 7:00 PM'
      WHERE updated_at = created_at
        AND slug IN (
          'dr-rohan-mehta',
          'dr-ananya-sharma',
          'dr-priya-deshmukh',
          'dr-arjun-kulkarni',
          'dr-neha-patil',
          'dr-aditya-joshi'
        )
        AND (
          working_days IN ('Monday – Saturday', 'Tuesday – Sunday', 'Monday - Saturday')
          OR timings IN ('10:00 AM – 6:30 PM', '10:30 AM – 7:00 PM', '11:00 AM – 7:00 PM', '10:00 AM – 6:00 PM')
        )
    `).run();
  }

  // 3. Seed existing NOVADENT services (from public Treatments.jsx)
  const serviceCount = (
    db.prepare("SELECT COUNT(*) as count FROM services").get() as { count: number }
  ).count;
  if (serviceCount === 0) {
    const initialServices = [
      {
        slug: "dental-check-up",
        number: "01",
        title: "Dental Check-Up",
        category: "PREVENTIVE CARE",
        duration: "30–45 MIN",
        price: "₹500 onwards",
        image: "/images/gallery/gallery-01.jpg",
        image_alt: "Dental check-up and oral examination",
        description:
          "Keep your smile healthy with a thorough dental examination and personalized oral-care guidance.",
        tags: JSON.stringify(["Oral examination", "Gum health", "Prevention"]),
        sort_order: 1,
      },
      {
        slug: "teeth-whitening",
        number: "02",
        title: "Teeth Whitening",
        category: "COSMETIC DENTISTRY",
        duration: "45–60 MIN",
        price: "₹4,000 onwards",
        image: "/images/gallery/gallery-02.jpg",
        image_alt: "Cosmetic dentistry and teeth whitening",
        description:
          "Explore whitening options designed around your dental needs and smile goals.",
        tags: JSON.stringify(["Smile enhancement", "Personalized care", "Confidence"]),
        sort_order: 2,
      },
      {
        slug: "dental-implants",
        number: "03",
        title: "Dental Implants",
        category: "RESTORATIVE CARE",
        duration: "PERSONALIZED PLAN",
        price: "₹25,000 onwards",
        image: "/images/gallery/gallery-03.jpg",
        image_alt: "Dental implant and tooth replacement treatment",
        description:
          "Explore tooth-replacement options with a treatment plan tailored to your oral health.",
        tags: JSON.stringify(["Tooth replacement", "Treatment planning", "Long-term care"]),
        sort_order: 3,
      },
      {
        slug: "orthodontics",
        number: "04",
        title: "Orthodontics",
        category: "SMILE ALIGNMENT",
        duration: "PERSONALIZED PLAN",
        price: "₹25,000 onwards",
        image: "/images/gallery/gallery-04.jpg",
        image_alt: "Orthodontic treatment and teeth alignment",
        description:
          "Discover suitable options for improving tooth alignment, bite function and smile balance.",
        tags: JSON.stringify(["Tooth alignment", "Bite assessment", "Progress reviews"]),
        sort_order: 4,
      },
      {
        slug: "dental-crowns",
        number: "05",
        title: "Dental Crowns",
        category: "RESTORATIVE DENTISTRY",
        duration: "CASE DEPENDENT",
        price: "₹2,000 onwards",
        image: "/images/gallery/gallery-05.jpg",
        image_alt: "Dental crown and restorative dental care",
        description:
          "Restore and protect damaged teeth with crown options selected for your individual needs.",
        tags: JSON.stringify(["Tooth protection", "Restoration", "Natural appearance"]),
        sort_order: 5,
      },
      {
        slug: "root-canal-care",
        number: "06",
        title: "Root Canal Care",
        category: "TOOTH PRESERVATION",
        duration: "CASE DEPENDENT",
        price: "₹3,500 onwards",
        image: "/images/gallery/gallery-06.jpg",
        image_alt: "Root canal treatment and tooth preservation",
        description:
          "Get an assessment for tooth pain or infection and learn about options to preserve your natural tooth.",
        tags: JSON.stringify(["Tooth preservation", "Pain assessment", "Aftercare"]),
        sort_order: 6,
      },
      {
        slug: "gum-health-care",
        number: "07",
        title: "Gum Health Care",
        category: "PREVENTIVE CARE",
        duration: "PERSONALIZED PLAN",
        price: "₹500 onwards",
        image: "/images/gallery/gallery-07.jpg",
        image_alt: "Gum health and periodontal dental care",
        description:
          "Support healthier gums with an assessment, practical guidance and a personalized care plan.",
        tags: JSON.stringify(["Gum assessment", "Oral hygiene", "Prevention"]),
        sort_order: 7,
      },
      {
        slug: "smile-consultation",
        number: "08",
        title: "Smile Consultation",
        category: "PERSONALIZED GUIDANCE",
        duration: "30 MIN APPROX.",
        price: "Price on consultation",
        image: "/images/gallery/gallery-08.jpg",
        image_alt: "Smile consultation and personalized dental planning",
        description:
          "Discuss your smile goals and explore suitable options after a professional assessment.",
        tags: JSON.stringify(["Smile goals", "Clear guidance", "Next steps"]),
        sort_order: 8,
      },
    ];

    const insertSvc = db.prepare(`
      INSERT INTO services (
        slug, number, title, category, duration, price, image, image_alt,
        description, tags, is_published, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);
    for (const s of initialServices) {
      insertSvc.run(
        s.slug,
        s.number,
        s.title,
        s.category,
        s.duration,
        s.price,
        s.image,
        s.image_alt,
        s.description,
        s.tags,
        s.sort_order
      );
    }
  }

  // 4. Seed existing published reviews (from public Reviews.jsx)
  const reviewCount = (
    db.prepare("SELECT COUNT(*) as count FROM reviews").get() as { count: number }
  ).count;
  if (reviewCount === 0) {
    const initialReviews = [
      {
        patient_name: "Priya Sharma",
        treatment: "Smile Makeover",
        rating: 5,
        quote:
          "The entire experience was comfortable and reassuring. The team explained every step clearly, and I felt genuinely cared for throughout my treatment.",
      },
      {
        patient_name: "Rahul Deshmukh",
        treatment: "Dental Check-up",
        rating: 5,
        quote:
          "The clinic feels modern and welcoming. The consultation was detailed, and all my questions were answered patiently.",
      },
      {
        patient_name: "Ananya Patil",
        treatment: "Teeth Alignment",
        rating: 5,
        quote:
          "I appreciated the clear guidance and professional approach. The team made my visits feel much less stressful.",
      },
      {
        patient_name: "Amit Kulkarni",
        treatment: "Root Canal Treatment",
        rating: 5,
        quote:
          "The procedure and aftercare were explained in a way that was easy to understand. The overall experience was reassuring.",
      },
    ];

    const insertReview = db.prepare(`
      INSERT INTO reviews (patient_name, treatment, rating, quote, status, is_published)
      VALUES (?, ?, ?, ?, 'Approved', 1)
    `);
    for (const r of initialReviews) {
      insertReview.run(r.patient_name, r.treatment, r.rating, r.quote);
    }
  }

  // 5. Seed clinic settings defaults
  const settingsCount = (
    db.prepare("SELECT COUNT(*) as count FROM clinic_settings").get() as {
      count: number;
    }
  ).count;
  if (settingsCount === 0) {
    const defaults: Record<string, string> = {
      clinicName: "NOVADENT Dental Care",
      tagline: "Modern dentistry with a human touch.",
      phone: "+91 90000 12345",
      whatsappNumber: "919000012345",
      email: "info@novadentcare.com",
      address: "Kharadi, Pune, Maharashtra, India",
      workingHours: "Monday – Sunday · 10:00 AM – 7:00 PM",
      appointmentSlots:
        "10:00 AM, 11:00 AM, 12:00 PM, 02:00 PM, 03:00 PM, 04:00 PM, 05:00 PM",
      confirmationNotice:
        "Your preferred date and time are requests only. An appointment is confirmed only after availability has been checked and confirmation has been provided.",
      emailOnNewAppointment: "true",
      emailOnStatusUpdate: "true",
      notifyOnInquiry: "true",
      notifyOnReview: "true",
      reminderLeadDays: "1",
    };

    const insertSetting = db.prepare(
      "INSERT INTO clinic_settings (setting_key, setting_value) VALUES (?, ?)"
    );
    for (const [k, v] of Object.entries(defaults)) {
      insertSetting.run(k, v);
    }
  }

  // 6. Seed demonstration patients, appointments, inquiries, and notifications when empty
  const today = getTodayInIndiaDate();
  const demoSeedFlag = db
    .prepare("SELECT setting_value FROM clinic_settings WHERE setting_key = 'demoDataSeeded'")
    .get() as { setting_value: string } | undefined;

  if (!demoSeedFlag) {
    const patientCount = (
      db.prepare("SELECT COUNT(*) as count FROM patients").get() as { count: number }
    ).count;
    const appointmentCount = (
      db.prepare("SELECT COUNT(*) as count FROM appointments").get() as { count: number }
    ).count;
    const inquiryCount = (
      db.prepare("SELECT COUNT(*) as count FROM contact_inquiries").get() as { count: number }
    ).count;
    const notificationCount = (
      db.prepare("SELECT COUNT(*) as count FROM notifications").get() as { count: number }
    ).count;

    if (patientCount === 0) {
      const demoPatients = [
        {
          patient_code: "PT-1001",
          name: "Sakshi Patil",
          email: "sakshi.patil@example.com",
          phone: "+919000010101",
          date_of_birth: "1998-06-25",
          gender: "Female",
          address: "Kharadi, Pune, Maharashtra",
          notes: "Routine preventive check-up patient; prefers morning slots.",
          created_at: `${offsetIsoDate(today, -5)} 10:15:00`,
        },
        {
          patient_code: "PT-1002",
          name: "Swapnali Patil",
          email: "swapnali.patil@example.com",
          phone: "+919000010102",
          date_of_birth: "1997-09-14",
          gender: "Female",
          address: "Viman Nagar, Pune, Maharashtra",
          notes: "Interested in cosmetic shade maintenance and annual scaling.",
          created_at: `${offsetIsoDate(today, -4)} 11:30:00`,
        },
        {
          patient_code: "PT-1003",
          name: "Akshata Chavan",
          email: "akshata.chavan@example.com",
          phone: "+919000010103",
          date_of_birth: "1995-03-19",
          gender: "Female",
          address: "Wagholi, Pune, Maharashtra",
          notes: "Evaluated for single-tooth implant; requested follow-up slot.",
          created_at: `${offsetIsoDate(today, -3)} 14:20:00`,
        },
        {
          patient_code: "PT-1004",
          name: "Priya Kulkarni",
          email: "priya.kulkarni@example.com",
          phone: "+919000010104",
          date_of_birth: "2001-11-08",
          gender: "Female",
          address: "Koregaon Park, Pune, Maharashtra",
          notes: "Undergoing orthodontic alignment assessment.",
          created_at: `${offsetIsoDate(today, -2)} 09:45:00`,
        },
        {
          patient_code: "PT-1005",
          name: "Riya Deshmukh",
          email: "riya.deshmukh@example.com",
          phone: "+919000010105",
          date_of_birth: "1994-01-27",
          gender: "Female",
          address: "Hadapsar, Pune, Maharashtra",
          notes: "Needs zirconia crown consultation for lower molar.",
          created_at: `${offsetIsoDate(today, -1)} 16:10:00`,
        },
        {
          patient_code: "PT-1006",
          name: "Neha Joshi",
          email: "neha.joshi@example.com",
          phone: "+919000010106",
          date_of_birth: "1996-08-03",
          gender: "Female",
          address: "Baner, Pune, Maharashtra",
          notes: "Reported mild sensitivity; scheduled for endodontic evaluation.",
          created_at: `${offsetIsoDate(today, -1)} 17:05:00`,
        },
        {
          patient_code: "PT-1007",
          name: "Aditi Sharma",
          email: "aditi.sharma@example.com",
          phone: "+919000010107",
          date_of_birth: "1993-05-12",
          gender: "Female",
          address: "Kalyani Nagar, Pune, Maharashtra",
          notes: "Preventive periodontal check-up and oral hygiene guidance.",
          created_at: `${today} 09:20:00`,
        },
        {
          patient_code: "PT-1008",
          name: "Sneha Pawar",
          email: "sneha.pawar@example.com",
          phone: "+919000010108",
          date_of_birth: "1999-12-21",
          gender: "Female",
          address: "Magarpatta City, Pune, Maharashtra",
          notes: "First-time smile consultation for upcoming family event.",
          created_at: `${today} 10:40:00`,
        },
      ];

      const insertPt = db.prepare(`
        INSERT INTO patients (
          patient_code, name, email, phone, date_of_birth, gender,
          address, notes, is_test, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
      `);
      for (const p of demoPatients) {
        insertPt.run(
          p.patient_code,
          p.name,
          p.email,
          p.phone,
          p.date_of_birth,
          p.gender,
          p.address,
          p.notes,
          p.created_at,
          p.created_at
        );
      }
    }

    if (appointmentCount === 0) {
      const findPatientId = (email: string): number | null => {
        const row = db
          .prepare("SELECT id FROM patients WHERE LOWER(email) = ? LIMIT 1")
          .get(email.toLowerCase()) as { id: number } | undefined;
        return row ? row.id : null;
      };

      const demoAppointments = [
        {
          appointment_id: "NOVA-20261001",
          name: "Sakshi Patil",
          email: "sakshi.patil@example.com",
          phone: "+919000010101",
          service: "Dental Check-Up",
          doctor: "Dr. Rohan Mehta",
          appointment_date: offsetIsoDate(today, -4),
          appointment_time: "10:00 AM",
          message: "Routine annual dental examination and cleaning.",
          status: "Completed",
          source: "Website",
          created_at: `${offsetIsoDate(today, -5)} 10:20:00`,
        },
        {
          appointment_id: "NOVA-20261002",
          name: "Swapnali Patil",
          email: "swapnali.patil@example.com",
          phone: "+919000010102",
          service: "Teeth Whitening",
          doctor: "Dr. Ananya Sharma",
          appointment_date: offsetIsoDate(today, -2),
          appointment_time: "11:00 AM",
          message: "Looking for gentle in-clinic shade brightening.",
          status: "Completed",
          source: "Website",
          created_at: `${offsetIsoDate(today, -4)} 11:35:00`,
        },
        {
          appointment_id: "NOVA-20261003",
          name: "Akshata Chavan",
          email: "akshata.chavan@example.com",
          phone: "+919000010103",
          service: "Dental Implants",
          doctor: "Dr. Arjun Kulkarni",
          appointment_date: offsetIsoDate(today, -1),
          appointment_time: "03:00 PM",
          message: "Patient requested cancellation due to outstation travel.",
          status: "Cancelled",
          source: "Clinic Desk",
          created_at: `${offsetIsoDate(today, -3)} 14:25:00`,
        },
        {
          appointment_id: "NOVA-20261004",
          name: "Priya Kulkarni",
          email: "priya.kulkarni@example.com",
          phone: "+919000010104",
          service: "Orthodontics",
          doctor: "Dr. Priya Deshmukh",
          appointment_date: today,
          appointment_time: "10:00 AM",
          message: "Consultation for clear aligners and bite alignment.",
          status: "Confirmed",
          source: "Website",
          created_at: `${offsetIsoDate(today, -2)} 09:50:00`,
        },
        {
          appointment_id: "NOVA-20261005",
          name: "Riya Deshmukh",
          email: "riya.deshmukh@example.com",
          phone: "+919000010105",
          service: "Dental Crowns",
          doctor: "Dr. Rohan Mehta",
          appointment_date: today,
          appointment_time: "04:00 PM",
          message: "Need assessment for lower right molar crown replacement.",
          status: "Pending",
          source: "Website",
          created_at: `${offsetIsoDate(today, -1)} 16:15:00`,
        },
        {
          appointment_id: "NOVA-20261006",
          name: "Neha Joshi",
          email: "neha.joshi@example.com",
          phone: "+919000010106",
          service: "Root Canal Care",
          doctor: "Dr. Aditya Joshi",
          appointment_date: offsetIsoDate(today, 1),
          appointment_time: "11:00 AM",
          message: "Mild toothache on chewing; prefers morning appointment.",
          status: "Confirmed",
          source: "Website",
          created_at: `${offsetIsoDate(today, -1)} 17:10:00`,
        },
        {
          appointment_id: "NOVA-20261007",
          name: "Aditi Sharma",
          email: "aditi.sharma@example.com",
          phone: "+919000010107",
          service: "Gum Health Care",
          doctor: "Dr. Neha Patil",
          appointment_date: offsetIsoDate(today, 1),
          appointment_time: "02:00 PM",
          message: "Gum sensitivity and preventive periodontal scaling.",
          status: "Pending",
          source: "Website",
          created_at: `${today} 09:25:00`,
        },
        {
          appointment_id: "NOVA-20261008",
          name: "Sneha Pawar",
          email: "sneha.pawar@example.com",
          phone: "+919000010108",
          service: "Smile Consultation",
          doctor: "Dr. Ananya Sharma",
          appointment_date: offsetIsoDate(today, 3),
          appointment_time: "05:00 PM",
          message: "Discuss smile enhancement timeline and treatment options.",
          status: "Confirmed",
          source: "Clinic Desk",
          created_at: `${today} 10:45:00`,
        },
      ];

      const insertAppt = db.prepare(`
        INSERT INTO appointments (
          appointment_id, patient_id, patient_name, phone, email, service,
          doctor, appointment_date, appointment_time, message, status, source,
          is_test, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
      `);

      for (const a of demoAppointments) {
        insertAppt.run(
          a.appointment_id,
          findPatientId(a.email),
          a.name,
          a.phone,
          a.email,
          a.service,
          a.doctor,
          a.appointment_date,
          a.appointment_time,
          a.message,
          a.status,
          a.source,
          a.created_at,
          a.created_at
        );
      }
    }

    if (inquiryCount === 0) {
      const demoInquiries = [
        {
          inquiry_code: "INQ-20261001",
          name: "Aarav Malhotra",
          email: "aarav.malhotra@example.com",
          phone: "+919000020101",
          subject: "Braces Consultation Pricing",
          message:
            "Hello, could you share the consultation fee and estimated duration for clear aligners or ceramic braces?",
          status: "New",
          admin_notes: null,
          created_at: `${today} 09:10:00`,
        },
        {
          inquiry_code: "INQ-20261002",
          name: "Meera Nair",
          email: "meera.nair@example.com",
          phone: "+919000020102",
          subject: "Sunday Appointment Availability",
          message:
            "Are afternoon or evening slots available this Sunday for a routine dental check-up and scaling?",
          status: "Read",
          admin_notes: "Reviewed Sunday 4:00 PM – 6:00 PM slot availability.",
          created_at: `${offsetIsoDate(today, -1)} 15:40:00`,
        },
        {
          inquiry_code: "INQ-20261003",
          name: "Kabir Verma",
          email: "kabir.verma@example.com",
          phone: "+919000020103",
          subject: "Dental Implant Recovery Timeline",
          message:
            "I had a molar extraction two months ago and would like to understand the healing timeline for a dental implant.",
          status: "In Progress",
          admin_notes: "Shared preliminary implant consultation checklist; follow-up call scheduled.",
          created_at: `${offsetIsoDate(today, -2)} 13:15:00`,
        },
        {
          inquiry_code: "INQ-20261004",
          name: "Tanvi Gokhale",
          email: "tanvi.gokhale@example.com",
          phone: "+919000020104",
          subject: "Teeth Whitening Sensitivity Query",
          message:
            "Do you offer gentle teeth whitening options suitable for patients with mild sensitivity to cold drinks?",
          status: "Resolved",
          admin_notes: "Explained desensitizing gel protocol and consultation process.",
          created_at: `${offsetIsoDate(today, -3)} 11:25:00`,
        },
        {
          inquiry_code: "INQ-20261005",
          name: "Omkar Bhosale",
          email: "omkar.bhosale@example.com",
          phone: "+919000020105",
          subject: "Clinic Parking & First Visit Prep",
          message:
            "Is visitor parking available near the Kharadi clinic, and should I bring my previous dental X-rays?",
          status: "New",
          admin_notes: null,
          created_at: `${today} 10:05:00`,
        },
      ];

      const insertInq = db.prepare(`
        INSERT INTO contact_inquiries (
          inquiry_code, name, email, phone, subject, message, status,
          admin_notes, is_test, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
      `);
      for (const inq of demoInquiries) {
        insertInq.run(
          inq.inquiry_code,
          inq.name,
          inq.email,
          inq.phone,
          inq.subject,
          inq.message,
          inq.status,
          inq.admin_notes,
          inq.created_at,
          inq.created_at
        );
      }
    }

    if (notificationCount === 0) {
      const demoNotifications = [
        {
          type: "status_update",
          title: "Appointment cancelled",
          message: `Akshata Chavan (NOVA-20261003) is now Cancelled · ${offsetIsoDate(today, -1)} 03:00 PM.`,
          reference_type: "appointment",
          reference_id: "NOVA-20261003",
          is_read: 1,
          created_at: `${offsetIsoDate(today, -2)} 16:45:00`,
        },
        {
          type: "inquiry",
          title: "Inquiry status updated",
          message: "Kabir Verma (INQ-20261003) marked as In Progress.",
          reference_type: "inquiry",
          reference_id: "INQ-20261003",
          is_read: 1,
          created_at: `${offsetIsoDate(today, -1)} 14:30:00`,
        },
        {
          type: "appointment",
          title: "New appointment request",
          message: `Riya Deshmukh requested Dental Crowns on ${today} at 04:00 PM.`,
          reference_type: "appointment",
          reference_id: "NOVA-20261005",
          is_read: 0,
          created_at: `${offsetIsoDate(today, -1)} 16:15:00`,
        },
        {
          type: "status_update",
          title: "Appointment confirmed",
          message: `Priya Kulkarni (NOVA-20261004) is now Confirmed · ${today} 10:00 AM.`,
          reference_type: "appointment",
          reference_id: "NOVA-20261004",
          is_read: 0,
          created_at: `${offsetIsoDate(today, -1)} 18:00:00`,
        },
        {
          type: "inquiry",
          title: "New contact inquiry",
          message: "Aarav Malhotra: Braces Consultation Pricing",
          reference_type: "inquiry",
          reference_id: "INQ-20261001",
          is_read: 0,
          created_at: `${today} 09:10:00`,
        },
        {
          type: "appointment",
          title: "New appointment request",
          message: `Aditi Sharma requested Gum Health Care on ${offsetIsoDate(today, 1)} at 02:00 PM.`,
          reference_type: "appointment",
          reference_id: "NOVA-20261007",
          is_read: 0,
          created_at: `${today} 09:25:00`,
        },
        {
          type: "inquiry",
          title: "New contact inquiry",
          message: "Omkar Bhosale: Clinic Parking & First Visit Prep",
          reference_type: "inquiry",
          reference_id: "INQ-20261005",
          is_read: 0,
          created_at: `${today} 10:05:00`,
        },
        {
          type: "appointment",
          title: "Appointment reminder",
          message: `Upcoming visit for Neha Joshi (Root Canal Care with Dr. Aditya Joshi) on ${offsetIsoDate(today, 1)} at 11:00 AM.`,
          reference_type: "appointment",
          reference_id: "NOVA-20261006",
          is_read: 0,
          created_at: `${today} 10:30:00`,
        },
      ];

      const insertNotif = db.prepare(`
        INSERT INTO notifications (
          type, title, message, reference_type, reference_id,
          is_read, is_test, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, 1, ?)
      `);
      for (const n of demoNotifications) {
        insertNotif.run(
          n.type,
          n.title,
          n.message,
          n.reference_type,
          n.reference_id,
          n.is_read,
          n.created_at
        );
      }
    }

    db.prepare(
      "INSERT OR IGNORE INTO clinic_settings (setting_key, setting_value) VALUES ('demoDataSeeded', 'true')"
    ).run();
  }
}

export function getClinicSettingsMap(): Record<string, string> {
  const db = getDb();
  const rows = db
    .prepare("SELECT setting_key, setting_value FROM clinic_settings")
    .all() as Array<{ setting_key: string; setting_value: string }>;
  const map: Record<string, string> = {};
  for (const row of rows) {
    map[row.setting_key] = row.setting_value;
  }
  return map;
}

export function createNotification(input: {
  type: string;
  title: string;
  message: string;
  referenceType?: string;
  referenceId?: string;
}) {
  const db = getDb();
  db.prepare(
    `INSERT INTO notifications (type, title, message, reference_type, reference_id, is_read)
     VALUES (?, ?, ?, ?, ?, 0)`
  ).run(
    input.type,
    input.title,
    input.message,
    input.referenceType || null,
    input.referenceId || null
  );
}

export function upsertPatientFromAppointment(input: {
  name: string;
  email: string;
  phone: string;
}): number {
  const db = getDb();
  const cleanEmail = input.email.trim().toLowerCase();
  const cleanPhone = input.phone.trim();

  const existing = db
    .prepare(
      "SELECT id FROM patients WHERE LOWER(email) = ? OR phone = ? LIMIT 1"
    )
    .get(cleanEmail, cleanPhone) as { id: number } | undefined;

  if (existing) {
    db.prepare(
      "UPDATE patients SET name = COALESCE(NULLIF(?, ''), name), updated_at = datetime('now') WHERE id = ?"
    ).run(input.name.trim(), existing.id);
    return existing.id;
  }

  const countRow = db
    .prepare("SELECT COALESCE(MAX(id), 0) as maxId FROM patients")
    .get() as { maxId: number };
  const patientCode = `PT-${String(countRow.maxId + 1001).padStart(4, "0")}`;

  const result = db
    .prepare(
      `INSERT INTO patients (patient_code, name, email, phone)
       VALUES (?, ?, ?, ?)`
    )
    .run(patientCode, input.name.trim(), cleanEmail, cleanPhone);

  return Number(result.lastInsertRowid);
}

export function slugify(value: string): string {
  return String(value || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}
