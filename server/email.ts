const REQUEST_TIMEOUT_MS = 10000;

export interface SendEmailInput {
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
}

export interface EmailSendResult {
  accepted: boolean;
  id?: string;
  error?: string;
}

export async function sendResendEmail({
  to,
  subject,
  text,
  replyTo,
}: SendEmailInput): Promise<EmailSendResult> {
  const apiKey = String(process.env.RESEND_API_KEY || "").trim();
  const from = String(process.env.APPOINTMENT_FROM_EMAIL || "").trim();

  if (!apiKey || !from || !to) {
    return {
      accepted: false,
      error: "Email configuration is incomplete.",
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject,
        text,
        ...(replyTo ? { reply_to: replyTo } : {}),
      }),
      signal: controller.signal,
    });

    const result = (await response.json().catch(() => ({}))) as {
      id?: string;
      message?: string;
    };

    if (!response.ok || !result.id) {
      return {
        accepted: false,
        error: result.message || "Email was not accepted.",
      };
    }

    return {
      accepted: true,
      id: result.id,
    };
  } catch {
    return {
      accepted: false,
      error: controller.signal.aborted
        ? "Email request timed out."
        : "Unable to reach the email provider.",
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function sendAppointmentNotifications(appointment: {
  appointment_id: string;
  patient_name: string;
  email: string;
  phone: string;
  service: string;
  doctor: string;
  appointment_date: string;
  appointment_time: string;
  message?: string | null;
}) {
  const clinicEmail = String(process.env.APPOINTMENT_TO_EMAIL || "").trim();
  const fromEmail = String(process.env.APPOINTMENT_FROM_EMAIL || "").trim();
  const resendKey = String(process.env.RESEND_API_KEY || "").trim();

  if (!clinicEmail || !fromEmail || !resendKey) {
    return {
      clinicEmailAccepted: false,
      patientEmailAccepted: false,
      error: "Email notifications are not configured.",
    };
  }

  const details = [
    `Appointment ID: ${appointment.appointment_id}`,
    `Patient: ${appointment.patient_name}`,
    `Email: ${appointment.email}`,
    `Phone: ${appointment.phone}`,
    `Treatment: ${appointment.service}`,
    `Preferred doctor: ${appointment.doctor}`,
    `Requested date: ${appointment.appointment_date}`,
    `Requested time: ${appointment.appointment_time}`,
    `Additional note: ${appointment.message || "None"}`,
  ].join("\n");

  const [clinicResult, patientResult] = await Promise.all([
    sendResendEmail({
      to: clinicEmail,
      replyTo: appointment.email,
      subject: "New NOVADENT appointment request",
      text: [
        "A new appointment request has been received.",
        "",
        "Please review the request and contact the patient to confirm availability.",
        "",
        details,
      ].join("\n"),
    }),
    sendResendEmail({
      to: appointment.email,
      subject: "We received your appointment request | NOVADENT",
      text: [
        `Hello ${appointment.patient_name},`,
        "",
        "Thank you for contacting NOVADENT Dental Care.",
        "We have received your appointment request.",
        "",
        `Appointment ID: ${appointment.appointment_id}`,
        `Treatment: ${appointment.service}`,
        `Preferred doctor: ${appointment.doctor}`,
        `Requested date: ${appointment.appointment_date}`,
        `Requested time: ${appointment.appointment_time}`,
        "",
        "Your requested date and time are not confirmed yet. Our team will contact you after reviewing availability.",
        "",
        "Thank you,",
        "NOVADENT Dental Care",
      ].join("\n"),
    }),
  ]);

  return {
    clinicEmailAccepted: clinicResult.accepted,
    clinicEmailError: clinicResult.accepted ? null : clinicResult.error,
    patientEmailAccepted: patientResult.accepted,
    patientEmailError: patientResult.accepted ? null : patientResult.error,
  };
}

export async function sendAppointmentStatusUpdateEmail(appointment: {
  appointment_id: string;
  patient_name: string;
  email: string;
  service: string;
  doctor: string;
  appointment_date: string;
  appointment_time: string;
  status: string;
}) {
  if (!appointment.email) return { accepted: false, error: "No patient email." };
  const statusLabel = appointment.status;
  return sendResendEmail({
    to: appointment.email,
    subject: `Appointment ${statusLabel} (${appointment.appointment_id}) | NOVADENT`,
    text: [
      `Hello ${appointment.patient_name},`,
      "",
      `Your NOVADENT Dental Care appointment (${appointment.appointment_id}) status has been updated to: ${statusLabel}.`,
      "",
      `Treatment: ${appointment.service}`,
      `Doctor: ${appointment.doctor}`,
      `Date: ${appointment.appointment_date}`,
      `Time: ${appointment.appointment_time}`,
      "",
      "If you need to reschedule or have any questions, please contact NOVADENT Dental Care.",
      "",
      "Thank you,",
      "NOVADENT Dental Care",
    ].join("\n"),
  });
}
