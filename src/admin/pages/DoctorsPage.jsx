import { useEffect, useMemo, useState } from "react";
import {
  CalendarClock,
  Edit3,
  Plus,
  Power,
  RefreshCw,
  Search,
  Stethoscope,
  Trash2,
  Upload,
} from "lucide-react";
import { apiRequest } from "../api/adminClient";
import { assetUrl } from "../../config/api";
import { useAdminAuth } from "../context/AdminAuthContext";
import {
  ConfirmDialog,
  EmptyState,
  Modal,
  StatusBadge,
  TableSkeleton,
} from "../components/AdminUI";

const DOCTOR_PRESETS = [
  "doctor-01.jpg",
  "doctor-02.jpg",
  "doctor-03.jpg",
  "doctor-04.jpg",
  "doctor-05.jpg",
  "doctor-06.jpg",
];

const AVAILABILITY_OPTIONS = ["Available", "By Appointment", "On Leave"];

const emptyDoctorForm = {
  name: "",
  role: "",
  qualification: "",
  experience: "",
  image: "doctor-01.jpg",
  description: "",
  specialties: "",
  working_days: "Monday – Sunday",
  timings: "10:00 AM – 7:00 PM",
  availability_status: "Available",
  is_active: true,
};

export function resolveDoctorImage(image) {
  if (!image) return "/images/doctors/doctor-01.jpg";
  if (
    image.startsWith("/") ||
    image.startsWith("http://") ||
    image.startsWith("https://")
  ) {
    return assetUrl(image);
  }
  return `${import.meta.env.BASE_URL}images/doctors/${image}`;
}

export default function DoctorsPage() {
  const { addToast } = useAdminAuth();

  const [doctors, setDoctors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyDoctorForm);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const loadDoctors = async () => {
    setLoading(true);
    try {
      const res = await apiRequest("/api/admin/doctors");
      setDoctors(res.doctors || []);
    } catch (err) {
      addToast(err.message || "Unable to load doctors.", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDoctors();
  }, []);

  const filteredDoctors = useMemo(() => {
    const q = query.trim().toLowerCase();
    return doctors.filter((doc) => {
      if (statusFilter === "active" && !doc.is_active) return false;
      if (statusFilter === "inactive" && doc.is_active) return false;
      if (!q) return true;
      const haystack = [
        doc.name,
        doc.role,
        doc.qualification,
        ...(doc.specialties || []),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [doctors, query, statusFilter]);

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyDoctorForm);
    setFormOpen(true);
  };

  const openEdit = (doc) => {
    setEditingId(doc.id);
    setForm({
      name: doc.name || "",
      role: doc.role || "",
      qualification: doc.qualification || "",
      experience: doc.experience || "",
      image: doc.image || "doctor-01.jpg",
      description: doc.description || "",
      specialties: Array.isArray(doc.specialties)
        ? doc.specialties.join(", ")
        : "",
      working_days: doc.working_days || "Monday – Sunday",
      timings: doc.timings || "10:00 AM – 7:00 PM",
      availability_status: doc.availability_status || "Available",
      is_active: Boolean(doc.is_active),
    });
    setFormOpen(true);
  };

  const handlePhotoUpload = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      addToast("Please upload a JPG, PNG, or WebP photograph.", "error");
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      addToast("Photograph must be smaller than 3 MB.", "error");
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      setUploading(true);
      try {
        const res = await apiRequest("/api/admin/upload", {
          method: "POST",
          body: {
            folder: "doctors",
            dataUrl: String(reader.result || ""),
          },
        });
        setForm((prev) => ({ ...prev, image: res.url }));
        addToast("Doctor photograph uploaded.", "success");
      } catch (err) {
        addToast(err.message || "Photo upload failed.", "error");
      } finally {
        setUploading(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...form,
        specialties: form.specialties
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      };
      if (editingId) {
        const res = await apiRequest(`/api/admin/doctors/${editingId}`, {
          method: "PATCH",
          body: payload,
        });
        setDoctors((prev) =>
          prev.map((d) => (d.id === editingId ? res.doctor : d))
        );
        addToast("Doctor profile updated.", "success");
      } else {
        const res = await apiRequest("/api/admin/doctors", {
          method: "POST",
          body: payload,
        });
        setDoctors((prev) => [...prev, res.doctor]);
        addToast("Doctor added to team.", "success");
      }
      setFormOpen(false);
    } catch (err) {
      addToast(err.message || "Could not save doctor profile.", "error");
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (doc) => {
    try {
      const res = await apiRequest(`/api/admin/doctors/${doc.id}`, {
        method: "PATCH",
        body: { is_active: !doc.is_active },
      });
      setDoctors((prev) => prev.map((d) => (d.id === doc.id ? res.doctor : d)));
      addToast(
        res.doctor.is_active
          ? `${doc.name} activated on public website.`
          : `${doc.name} deactivated.`,
        "info"
      );
    } catch (err) {
      addToast(err.message || "Unable to update doctor status.", "error");
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await apiRequest(`/api/admin/doctors/${deleteTarget.id}`, {
        method: "DELETE",
      });
      setDoctors((prev) => prev.filter((d) => d.id !== deleteTarget.id));
      setDeleteTarget(null);
      addToast("Doctor profile removed.", "info");
    } catch (err) {
      addToast(err.message || "Unable to delete doctor profile.", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="ndPageHeader">
        <div>
          <h1>Doctor Management</h1>
          <p>
            Manage clinical profiles, specializations, schedules, and public
            website visibility for NOVADENT specialists.
          </p>
        </div>
        <div className="ndHeaderActions">
          <button
            type="button"
            className="ndBtn ndBtn--secondary"
            onClick={loadDoctors}
            disabled={loading}
          >
            <RefreshCw size={15} />
            Refresh
          </button>
          <button
            type="button"
            className="ndBtn ndBtn--primary"
            onClick={openCreate}
          >
            <Plus size={15} />
            Add Doctor
          </button>
        </div>
      </div>

      <section className="ndPanel" style={{ marginBottom: "18px" }}>
        <div className="ndToolbar">
          <div className="ndFilterGroup">
            <div className="ndSearchBox">
              <Search size={15} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search doctor name, role, or specialty..."
                aria-label="Search doctors"
              />
            </div>

            <select
              className="ndSelect"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter doctors by profile status"
            >
              <option value="all">All Profiles ({doctors.length})</option>
              <option value="active">
                Active ({doctors.filter((d) => d.is_active).length})
              </option>
              <option value="inactive">
                Inactive ({doctors.filter((d) => !d.is_active).length})
              </option>
            </select>
          </div>
        </div>
      </section>

      {loading ? (
        <section className="ndPanel">
          <TableSkeleton rows={5} cols={4} />
        </section>
      ) : filteredDoctors.length === 0 ? (
        <section className="ndPanel">
          <EmptyState
            icon={Stethoscope}
            title="No doctors match your filter"
            description="Adjust your search or add a new specialist to your clinical directory."
            action={
              <button
                type="button"
                className="ndBtn ndBtn--primary"
                onClick={openCreate}
              >
                <Plus size={15} />
                Add Doctor
              </button>
            }
          />
        </section>
      ) : (
        <div className="ndCardGrid">
          {filteredDoctors.map((doc, idx) => (
            <article className="ndEntityCard" key={doc.id}>
              <div className="ndEntityMedia">
                <img
                  src={resolveDoctorImage(doc.image)}
                  alt={doc.name}
                  loading="lazy"
                />
              </div>

              <div className="ndEntityBody">
                <div className="ndEntityMeta">
                  <span>
                    {String(idx + 1).padStart(2, "0")} · {doc.experience}
                  </span>
                  <StatusBadge status={doc.is_active ? "Active" : "Inactive"} />
                </div>

                <h3>{doc.name}</h3>
                <span className="ndCellSub" style={{ color: "var(--nd-blue)", fontWeight: 600 }}>
                  {doc.role}
                </span>
                <p className="ndEntityDesc">{doc.description}</p>

                <div className="ndEntityDetails">
                  <div>
                    <strong>Qualification:</strong> {doc.qualification}
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                    <CalendarClock size={13} />
                    <span>
                      {doc.working_days} · {doc.timings}
                    </span>
                  </div>
                  <div>
                    <strong>Availability:</strong> {doc.availability_status}
                  </div>
                  {doc.specialties?.length > 0 && (
                    <div>
                      <strong>Focus:</strong> {doc.specialties.join(" · ")}
                    </div>
                  )}
                </div>

                <div className="ndEntityActions">
                  <button
                    type="button"
                    className="ndBtn ndBtn--secondary ndBtn--sm"
                    onClick={() => toggleActive(doc)}
                  >
                    <Power size={14} />
                    {doc.is_active ? "Deactivate" : "Activate"}
                  </button>

                  <div className="ndActionRow">
                    <button
                      type="button"
                      className="ndActionBtn"
                      title="Edit doctor profile"
                      aria-label={`Edit ${doc.name}`}
                      onClick={() => openEdit(doc)}
                    >
                      <Edit3 size={15} />
                    </button>
                    <button
                      type="button"
                      className="ndActionBtn ndActionBtn--danger"
                      title="Delete doctor profile"
                      aria-label={`Delete ${doc.name}`}
                      onClick={() => setDeleteTarget(doc)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal
        open={formOpen}
        title={editingId ? "Edit Doctor Profile" : "Add New Doctor"}
        kicker="CLINICAL TEAM"
        size="lg"
        onClose={() => setFormOpen(false)}
      >
        <form onSubmit={handleSave}>
          <div className="ndFormGrid">
            <div className="ndField ndField--full">
              <label>Doctor Photograph</label>
              <div className="ndUploadRow">
                <img
                  className="ndUploadThumb"
                  src={resolveDoctorImage(form.image)}
                  alt="Doctor preview"
                />
                <div style={{ display: "grid", gap: "8px", flex: 1 }}>
                  <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center" }}>
                    <label
                      htmlFor="doc-photo-upload"
                      className="ndBtn ndBtn--secondary ndBtn--sm"
                      style={{ cursor: "pointer" }}
                    >
                      <Upload size={14} />
                      {uploading ? "Uploading..." : "Upload Photo (JPG/PNG/WebP)"}
                    </label>
                    <input
                      id="doc-photo-upload"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handlePhotoUpload}
                      style={{ display: "none" }}
                    />
                    <select
                      className="ndSelect"
                      aria-label="Choose existing clinic photo"
                      value={DOCTOR_PRESETS.includes(form.image) ? form.image : ""}
                      onChange={(e) => {
                        if (e.target.value) {
                          setForm((f) => ({ ...f, image: e.target.value }));
                        }
                      }}
                    >
                      <option value="">Existing clinic portraits...</option>
                      {DOCTOR_PRESETS.map((preset) => (
                        <option key={preset} value={preset}>
                          {preset}
                        </option>
                      ))}
                    </select>
                  </div>
                  <span className="ndCellSub">
                    Current path: {form.image}
                  </span>
                </div>
              </div>
            </div>

            <div className="ndField">
              <label htmlFor="doc-name">Doctor Name</label>
              <input
                id="doc-name"
                placeholder="Dr. Rohan Mehta"
                value={form.name}
                onChange={(e) =>
                  setForm((f) => ({ ...f, name: e.target.value }))
                }
                required
              />
            </div>

            <div className="ndField">
              <label htmlFor="doc-role">Specialization / Role</label>
              <input
                id="doc-role"
                placeholder="Lead Dental Surgeon"
                value={form.role}
                onChange={(e) =>
                  setForm((f) => ({ ...f, role: e.target.value }))
                }
                required
              />
            </div>

            <div className="ndField">
              <label htmlFor="doc-qual">Qualifications</label>
              <input
                id="doc-qual"
                placeholder="MDS, Advanced Dental Care"
                value={form.qualification}
                onChange={(e) =>
                  setForm((f) => ({ ...f, qualification: e.target.value }))
                }
                required
              />
            </div>

            <div className="ndField">
              <label htmlFor="doc-exp">Experience</label>
              <input
                id="doc-exp"
                placeholder="12+ Years"
                value={form.experience}
                onChange={(e) =>
                  setForm((f) => ({ ...f, experience: e.target.value }))
                }
                required
              />
            </div>

            <div className="ndField">
              <label htmlFor="doc-days">Working Days</label>
              <input
                id="doc-days"
                placeholder="Monday – Saturday"
                value={form.working_days}
                onChange={(e) =>
                  setForm((f) => ({ ...f, working_days: e.target.value }))
                }
              />
            </div>

            <div className="ndField">
              <label htmlFor="doc-timings">Working Timings</label>
              <input
                id="doc-timings"
                placeholder="10:00 AM – 7:00 PM"
                value={form.timings}
                onChange={(e) =>
                  setForm((f) => ({ ...f, timings: e.target.value }))
                }
              />
            </div>

            <div className="ndField">
              <label htmlFor="doc-avail">Availability Status</label>
              <select
                id="doc-avail"
                value={form.availability_status}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    availability_status: e.target.value,
                  }))
                }
              >
                {AVAILABILITY_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div className="ndField">
              <label htmlFor="doc-active">Website Visibility</label>
              <select
                id="doc-active"
                value={form.is_active ? "active" : "inactive"}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    is_active: e.target.value === "active",
                  }))
                }
              >
                <option value="active">Active (Visible on website)</option>
                <option value="inactive">Inactive (Hidden)</option>
              </select>
            </div>

            <div className="ndField ndField--full">
              <label htmlFor="doc-spec">Specialties (comma-separated)</label>
              <input
                id="doc-spec"
                placeholder="General Dentistry, Smile Care"
                value={form.specialties}
                onChange={(e) =>
                  setForm((f) => ({ ...f, specialties: e.target.value }))
                }
              />
            </div>

            <div className="ndField ndField--full">
              <label htmlFor="doc-desc">Bio / Clinical Focus</label>
              <textarea
                id="doc-desc"
                value={form.description}
                onChange={(e) =>
                  setForm((f) => ({ ...f, description: e.target.value }))
                }
              />
            </div>
          </div>

          <div
            className="ndHeaderActions"
            style={{ marginTop: "20px", justifyContent: "flex-end" }}
          >
            <button
              type="button"
              className="ndBtn ndBtn--secondary"
              onClick={() => setFormOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="ndBtn ndBtn--primary"
              disabled={saving || uploading}
            >
              {saving
                ? "Saving..."
                : editingId
                  ? "Update Doctor"
                  : "Add Doctor"}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Doctor Profile"
        message={`Remove ${deleteTarget?.name} from the clinical directory? Historical appointments referencing this doctor will remain intact.`}
        confirmLabel="Delete Doctor"
        danger
        loading={saving}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
