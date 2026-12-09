import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Save,
  ShieldCheck,
} from "lucide-react";
import { apiRequest } from "../api/adminClient";
import { useAdminAuth } from "../context/AdminAuthContext";
import { TableSkeleton } from "../components/AdminUI";

export default function SettingsPage() {
  const { addToast, refreshUser } = useAdminAuth();

  const [loading, setLoading] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingClinic, setSavingClinic] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  const [adminForm, setAdminForm] = useState({
    name: "",
    email: "",
    role: "Administrator",
    last_login_at: "",
  });

  const [clinicForm, setClinicForm] = useState({
    clinicName: "",
    tagline: "",
    phone: "",
    whatsappNumber: "",
    email: "",
    address: "",
    workingHours: "",
    appointmentSlots: "",
    confirmationNotice: "",
    emailOnNewAppointment: "true",
    emailOnStatusUpdate: "true",
    notifyOnInquiry: "true",
    notifyOnReview: "true",
    reminderLeadDays: "1",
  });

  const [integrations, setIntegrations] = useState({
    resendConfigured: false,
    supabaseConfigured: false,
  });

  const [pwForm, setPwForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [showPw, setShowPw] = useState({
    current: false,
    next: false,
    confirm: false,
  });

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const res = await apiRequest("/api/admin/settings");
        if (cancelled) return;
        if (res.admin) {
          setAdminForm({
            name: res.admin.name || "",
            email: res.admin.email || "",
            role: res.admin.role || "Administrator",
            last_login_at: res.admin.last_login_at || "",
          });
        }
        if (res.settings) {
          setClinicForm((prev) => ({ ...prev, ...res.settings }));
        }
        if (res.integrationStatus) {
          setIntegrations(res.integrationStatus);
        }
      } catch (err) {
        addToast(err.message || "Unable to load settings.", "error");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const saveAdminProfile = async (event) => {
    event.preventDefault();
    setSavingProfile(true);
    try {
      await apiRequest("/api/admin/settings", {
        method: "PATCH",
        body: {
          admin: {
            name: adminForm.name,
            email: adminForm.email,
          },
        },
      });
      await refreshUser();
      addToast("Administrator profile updated.", "success");
    } catch (err) {
      addToast(err.message || "Could not update administrator profile.", "error");
    } finally {
      setSavingProfile(false);
    }
  };

  const saveClinicSettings = async (event) => {
    event.preventDefault();
    setSavingClinic(true);
    try {
      await apiRequest("/api/admin/settings", {
        method: "PATCH",
        body: { settings: clinicForm },
      });
      addToast("Clinic & notification settings saved.", "success");
    } catch (err) {
      addToast(err.message || "Could not save clinic settings.", "error");
    } finally {
      setSavingClinic(false);
    }
  };

  const handlePasswordChange = async (event) => {
    event.preventDefault();
    if (pwForm.newPassword.length < 8) {
      addToast("New password must be at least 8 characters.", "error");
      return;
    }
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      addToast("New password and confirmation do not match.", "error");
      return;
    }
    setSavingPassword(true);
    try {
      await apiRequest("/api/admin/auth/change-password", {
        method: "POST",
        body: {
          currentPassword: pwForm.currentPassword,
          newPassword: pwForm.newPassword,
        },
      });
      setPwForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
      addToast("Password updated securely.", "success");
    } catch (err) {
      addToast(err.message || "Password change failed.", "error");
    } finally {
      setSavingPassword(false);
    }
  };

  if (loading) {
    return (
      <section className="ndPanel">
        <TableSkeleton rows={6} cols={2} />
      </section>
    );
  }

  return (
    <div>
      <div className="ndPageHeader">
        <div>
          <h1>Clinic &amp; Account Settings</h1>
          <p>
            Manage administrator account details, password security, clinic
            contact configuration, appointment slots, and notification
            preferences.
          </p>
        </div>
      </div>

      <div className="ndSettingsGrid">
        {/* Left Column: Admin Profile & Password Change */}
        <div style={{ display: "grid", gap: "18px", alignContent: "start" }}>
          <section className="ndPanel">
            <div className="ndPanelHeader">
              <div>
                <h2>Admin Profile</h2>
                <p>Account identity shown in the clinic dashboard</p>
              </div>
            </div>
            <form className="ndPanelBody" onSubmit={saveAdminProfile}>
              <div className="ndFormGrid">
                <div className="ndField ndField--full">
                  <label htmlFor="set-admin-name">Administrator Name</label>
                  <input
                    id="set-admin-name"
                    value={adminForm.name}
                    onChange={(e) =>
                      setAdminForm((f) => ({ ...f, name: e.target.value }))
                    }
                    required
                  />
                </div>
                <div className="ndField ndField--full">
                  <label htmlFor="set-admin-email">Login Email Address</label>
                  <input
                    id="set-admin-email"
                    type="email"
                    value={adminForm.email}
                    onChange={(e) =>
                      setAdminForm((f) => ({ ...f, email: e.target.value }))
                    }
                    required
                  />
                </div>
                <div className="ndField">
                  <label>Role</label>
                  <input value={adminForm.role} disabled />
                </div>
                <div className="ndField">
                  <label>Last Login</label>
                  <input
                    className="ndTabular"
                    value={adminForm.last_login_at || "Current session"}
                    disabled
                  />
                </div>
              </div>
              <div style={{ marginTop: "18px", display: "flex", justifyContent: "flex-end" }}>
                <button
                  type="submit"
                  className="ndBtn ndBtn--primary"
                  disabled={savingProfile}
                >
                  <Save size={15} />
                  {savingProfile ? "Saving..." : "Update Profile"}
                </button>
              </div>
            </form>
          </section>

          <section className="ndPanel">
            <div className="ndPanelHeader">
              <div>
                <h2>Change Password</h2>
                <p>Update your administrator password (minimum 8 characters)</p>
              </div>
            </div>
            <form className="ndPanelBody" onSubmit={handlePasswordChange}>
              <div style={{ display: "grid", gap: "14px" }}>
                <div className="ndField">
                  <label htmlFor="pw-current">Current Password</label>
                  <div className="ndInputIconWrap">
                    <KeyRound size={15} />
                    <input
                      id="pw-current"
                      type={showPw.current ? "text" : "password"}
                      value={pwForm.currentPassword}
                      onChange={(e) =>
                        setPwForm((f) => ({
                          ...f,
                          currentPassword: e.target.value,
                        }))
                      }
                      required
                    />
                    <button
                      type="button"
                      className="ndPasswordToggle"
                      aria-label={
                        showPw.current
                          ? "Hide current password"
                          : "Show current password"
                      }
                      onClick={() =>
                        setShowPw((s) => ({ ...s, current: !s.current }))
                      }
                    >
                      {showPw.current ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>

                <div className="ndField">
                  <label htmlFor="pw-new">New Password</label>
                  <div className="ndInputIconWrap">
                    <ShieldCheck size={15} />
                    <input
                      id="pw-new"
                      type={showPw.next ? "text" : "password"}
                      value={pwForm.newPassword}
                      onChange={(e) =>
                        setPwForm((f) => ({
                          ...f,
                          newPassword: e.target.value,
                        }))
                      }
                      minLength={8}
                      required
                    />
                    <button
                      type="button"
                      className="ndPasswordToggle"
                      aria-label={
                        showPw.next ? "Hide new password" : "Show new password"
                      }
                      onClick={() =>
                        setShowPw((s) => ({ ...s, next: !s.next }))
                      }
                    >
                      {showPw.next ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>

                <div className="ndField">
                  <label htmlFor="pw-confirm">Confirm New Password</label>
                  <div className="ndInputIconWrap">
                    <ShieldCheck size={15} />
                    <input
                      id="pw-confirm"
                      type={showPw.confirm ? "text" : "password"}
                      value={pwForm.confirmPassword}
                      onChange={(e) =>
                        setPwForm((f) => ({
                          ...f,
                          confirmPassword: e.target.value,
                        }))
                      }
                      minLength={8}
                      required
                    />
                    <button
                      type="button"
                      className="ndPasswordToggle"
                      aria-label={
                        showPw.confirm
                          ? "Hide confirm password"
                          : "Show confirm password"
                      }
                      onClick={() =>
                        setShowPw((s) => ({ ...s, confirm: !s.confirm }))
                      }
                    >
                      {showPw.confirm ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>
              </div>

              <div style={{ marginTop: "18px", display: "flex", justifyContent: "flex-end" }}>
                <button
                  type="submit"
                  className="ndBtn ndBtn--accent"
                  disabled={savingPassword}
                >
                  <KeyRound size={15} />
                  {savingPassword ? "Updating..." : "Update Password"}
                </button>
              </div>
            </form>
          </section>

          <section className="ndPanel">
            <div className="ndPanelHeader">
              <div>
                <h2>External Services</h2>
                <p>Server-side email and cloud sync configuration</p>
              </div>
            </div>
            <div className="ndPanelBody">
              <div className="ndDetailList">
                <div className="ndDetailRow">
                  <span>Resend Email Notifications</span>
                  <strong style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                    <CheckCircle2
                      size={15}
                      color={integrations.resendConfigured ? "#16a34a" : "#94a3b8"}
                    />
                    {integrations.resendConfigured
                      ? "Configured"
                      : "Pending Env Vars"}
                  </strong>
                </div>
                <div className="ndDetailRow">
                  <span>Supabase Cloud Sync</span>
                  <strong style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                    <CheckCircle2
                      size={15}
                      color={integrations.supabaseConfigured ? "#16a34a" : "#94a3b8"}
                    />
                    {integrations.supabaseConfigured
                      ? "Connected"
                      : "Local SQLite Active"}
                  </strong>
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Right Column: Clinic Info, Hours, Slots, Notification Preferences */}
        <section className="ndPanel" style={{ alignSelf: "start" }}>
          <div className="ndPanelHeader">
            <div>
              <h2>Clinic Information &amp; Preferences</h2>
              <p>Contact metadata, working hours, slots, and notification rules</p>
            </div>
          </div>

          <form className="ndPanelBody" onSubmit={saveClinicSettings}>
            <div className="ndFormGrid">
              <div className="ndField">
                <label htmlFor="cl-name">Clinic Name</label>
                <input
                  id="cl-name"
                  value={clinicForm.clinicName}
                  onChange={(e) =>
                    setClinicForm((f) => ({ ...f, clinicName: e.target.value }))
                  }
                />
              </div>

              <div className="ndField">
                <label htmlFor="cl-email">Public Contact Email</label>
                <input
                  id="cl-email"
                  type="email"
                  value={clinicForm.email}
                  onChange={(e) =>
                    setClinicForm((f) => ({ ...f, email: e.target.value }))
                  }
                />
              </div>

              <div className="ndField">
                <label htmlFor="cl-phone">Clinic Phone</label>
                <input
                  id="cl-phone"
                  value={clinicForm.phone}
                  onChange={(e) =>
                    setClinicForm((f) => ({ ...f, phone: e.target.value }))
                  }
                />
              </div>

              <div className="ndField">
                <label htmlFor="cl-wa">WhatsApp Digits</label>
                <input
                  id="cl-wa"
                  value={clinicForm.whatsappNumber}
                  onChange={(e) =>
                    setClinicForm((f) => ({
                      ...f,
                      whatsappNumber: e.target.value,
                    }))
                  }
                />
              </div>

              <div className="ndField ndField--full">
                <label htmlFor="cl-tagline">Clinic Tagline</label>
                <input
                  id="cl-tagline"
                  value={clinicForm.tagline}
                  onChange={(e) =>
                    setClinicForm((f) => ({ ...f, tagline: e.target.value }))
                  }
                />
              </div>

              <div className="ndField ndField--full">
                <label htmlFor="cl-address">Clinic Address</label>
                <input
                  id="cl-address"
                  value={clinicForm.address}
                  onChange={(e) =>
                    setClinicForm((f) => ({ ...f, address: e.target.value }))
                  }
                />
              </div>

              <div className="ndField ndField--full">
                <label htmlFor="cl-hours">Working Days &amp; Hours</label>
                <input
                  id="cl-hours"
                  value={clinicForm.workingHours}
                  onChange={(e) =>
                    setClinicForm((f) => ({
                      ...f,
                      workingHours: e.target.value,
                    }))
                  }
                />
              </div>

              <div className="ndField ndField--full">
                <label htmlFor="cl-slots">
                  Appointment Time Slots (comma-separated)
                </label>
                <input
                  id="cl-slots"
                  value={clinicForm.appointmentSlots}
                  onChange={(e) =>
                    setClinicForm((f) => ({
                      ...f,
                      appointmentSlots: e.target.value,
                    }))
                  }
                />
              </div>

              <div className="ndField ndField--full">
                <label htmlFor="cl-notice">Booking Confirmation Notice</label>
                <textarea
                  id="cl-notice"
                  value={clinicForm.confirmationNotice}
                  onChange={(e) =>
                    setClinicForm((f) => ({
                      ...f,
                      confirmationNotice: e.target.value,
                    }))
                  }
                />
              </div>
            </div>

            <div style={{ marginTop: "20px", paddingTop: "14px", borderTop: "1px solid var(--nd-border)" }}>
              <h3 style={{ fontSize: "14px", color: "var(--nd-navy)", marginBottom: "8px" }}>
                Notification Preferences
              </h3>

              <div className="ndToggleRow">
                <div>
                  <strong>Email on new appointment request</strong>
                  <span>Send Resend notification emails when bookings arrive</span>
                </div>
                <input
                  type="checkbox"
                  aria-label="Email on new appointment request"
                  checked={clinicForm.emailOnNewAppointment !== "false"}
                  onChange={(e) =>
                    setClinicForm((f) => ({
                      ...f,
                      emailOnNewAppointment: e.target.checked ? "true" : "false",
                    }))
                  }
                />
              </div>

              <div className="ndToggleRow">
                <div>
                  <strong>Email patient on status confirmation or reschedule</strong>
                  <span>Allow optional status notification emails from Admin</span>
                </div>
                <input
                  type="checkbox"
                  aria-label="Email patient on status update"
                  checked={clinicForm.emailOnStatusUpdate !== "false"}
                  onChange={(e) =>
                    setClinicForm((f) => ({
                      ...f,
                      emailOnStatusUpdate: e.target.checked ? "true" : "false",
                    }))
                  }
                />
              </div>

              <div className="ndToggleRow">
                <div>
                  <strong>Alert on new contact inquiry</strong>
                  <span>Create an admin notification when a Contact enquiry is submitted</span>
                </div>
                <input
                  type="checkbox"
                  aria-label="Alert on new contact inquiry"
                  checked={clinicForm.notifyOnInquiry !== "false"}
                  onChange={(e) =>
                    setClinicForm((f) => ({
                      ...f,
                      notifyOnInquiry: e.target.checked ? "true" : "false",
                    }))
                  }
                />
              </div>

              <div className="ndToggleRow">
                <div>
                  <strong>Alert on new patient review</strong>
                  <span>Create an admin notification when a patient review needs moderation</span>
                </div>
                <input
                  type="checkbox"
                  aria-label="Alert on new patient review"
                  checked={clinicForm.notifyOnReview !== "false"}
                  onChange={(e) =>
                    setClinicForm((f) => ({
                      ...f,
                      notifyOnReview: e.target.checked ? "true" : "false",
                    }))
                  }
                />
              </div>

              <div className="ndToggleRow">
                <div>
                  <strong>Upcoming appointment reminder window</strong>
                  <span>Days ahead to flag upcoming bookings in Notifications</span>
                </div>
                <select
                  className="ndSelect"
                  aria-label="Reminder lead days"
                  value={clinicForm.reminderLeadDays || "1"}
                  onChange={(e) =>
                    setClinicForm((f) => ({
                      ...f,
                      reminderLeadDays: e.target.value,
                    }))
                  }
                >
                  <option value="0">Same day only</option>
                  <option value="1">1 day ahead</option>
                  <option value="2">2 days ahead</option>
                  <option value="3">3 days ahead</option>
                  <option value="7">7 days ahead</option>
                </select>
              </div>
            </div>

            <div style={{ marginTop: "18px", display: "flex", justifyContent: "flex-end" }}>
              <button
                type="submit"
                className="ndBtn ndBtn--primary"
                disabled={savingClinic}
              >
                <Save size={15} />
                {savingClinic ? "Saving..." : "Save Clinic Settings"}
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
