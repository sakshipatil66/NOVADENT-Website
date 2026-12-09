import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createClient } from "@supabase/supabase-js";
import { hashPassword } from "./crypto.ts";

const DATA_DIR = path.resolve(process.cwd(), ".novadent-data");
const DB_PATH = path.join(DATA_DIR, "novadent.db");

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
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS clinic_settings (
      setting_key TEXT PRIMARY KEY,
      setting_value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  seedInitialData(db);
  dbInstance = db;
  return db;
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
