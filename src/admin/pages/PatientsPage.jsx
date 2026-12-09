import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Edit3,
  Eye,
  RefreshCw,
  Search,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { apiRequest } from "../api/adminClient";
import { useAdminAuth } from "../context/AdminAuthContext";
import {
  ConfirmDialog,
  EmptyState,
  Modal,
  Pagination,
  StatusBadge,
  TableSkeleton,
} from "../components/AdminUI";

const PAGE_SIZE = 10;

const emptyPatient = {
  name: "",
  email: "",
  phone: "",
  date_of_birth: "",
  gender: "",
  address: "",
  notes: "",
};

export default function PatientsPage() {
  const { addToast } = useAdminAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [patients, setPatients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(1);

  const [detailData, setDetailData] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyPatient);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);

  const loadPatients = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set("q", query.trim());
      if (filter !== "all") params.set("filter", filter);
      const res = await apiRequest(`/api/admin/patients?${params.toString()}`);
      setPatients(res.patients || []);
      setPage(1);
    } catch (err) {
      addToast(err.message || "Unable to load patients.", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPatients();
  }, [filter]);

  useEffect(() => {
    if (searchParams.get("new") === "1") {
      openCreate();
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const totalPages = Math.max(1, Math.ceil(patients.length / PAGE_SIZE));
  const pagedPatients = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return patients.slice(start, start + PAGE_SIZE);
  }, [patients, page]);

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyPatient);
    setFormOpen(true);
  };

  const openEdit = (patient) => {
    setEditingId(patient.id);
    setForm({
      name: patient.name || "",
      email: patient.email || "",
      phone: patient.phone || "",
      date_of_birth: patient.date_of_birth || "",
      gender: patient.gender || "",
      address: patient.address || "",
      notes: patient.notes || "",
    });
    setFormOpen(true);
  };

  const openProfile = async (patient) => {
    setLoadingDetail(true);
    setDetailData({ patient, appointments: [] });
    try {
      const res = await apiRequest(`/api/admin/patients/${patient.id}`);
      setDetailData(res);
    } catch (err) {
      addToast(err.message || "Unable to load patient history.", "error");
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleSave = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      if (editingId) {
        await apiRequest(`/api/admin/patients/${editingId}`, {
          method: "PATCH",
          body: form,
        });
        addToast("Patient record updated.", "success");
      } else {
        await apiRequest("/api/admin/patients", {
          method: "POST",
          body: form,
        });
        addToast("Patient registered.", "success");
      }
      setFormOpen(false);
      await loadPatients();
    } catch (err) {
      addToast(err.message || "Could not save patient record.", "error");
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await apiRequest(`/api/admin/patients/${deleteTarget.id}`, {
        method: "DELETE",
      });
      setPatients((prev) => prev.filter((p) => p.id !== deleteTarget.id));
      setDeleteTarget(null);
      addToast("Patient removed.", "info");
    } catch (err) {
      addToast(err.message || "Unable to delete patient.", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="ndPageHeader">
        <div>
          <h1>Patient Directory</h1>
          <p>
            Manage patient contact profiles and view real appointment and
            completed treatment history linked to clinic bookings.
          </p>
        </div>
        <div className="ndHeaderActions">
          <button
            type="button"
            className="ndBtn ndBtn--secondary"
            onClick={loadPatients}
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
            <UserPlus size={15} />
            Add Patient
          </button>
        </div>
      </div>

      <section className="ndPanel">
        <div className="ndToolbar">
          <div className="ndFilterGroup">
            <form
              className="ndSearchBox"
              onSubmit={(e) => {
                e.preventDefault();
                loadPatients();
              }}
            >
              <Search size={15} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search patient name, email, phone, or code..."
                aria-label="Search patients"
              />
            </form>

            <select
              className="ndSelect"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              aria-label="Filter patients"
            >
              <option value="all">All Patients</option>
              <option value="with_appointments">With Appointments</option>
              <option value="completed_care">Completed Treatments</option>
            </select>
          </div>
        </div>

        {loading ? (
          <TableSkeleton rows={5} cols={5} />
        ) : pagedPatients.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No patient records yet"
            description="Patients are added automatically when appointments are submitted, or you can register a patient manually."
            action={
              <button
                type="button"
                className="ndBtn ndBtn--primary"
                onClick={openCreate}
              >
                <UserPlus size={15} />
                Add Patient
              </button>
            }
          />
        ) : (
          <div className="ndTableWrap">
            <table className="ndTable">
              <thead>
                <tr>
                  <th>Patient</th>
                  <th>Contact Info</th>
                  <th>Appointments</th>
                  <th>Completed Treatments</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {pagedPatients.map((pt) => (
                  <tr key={pt.id}>
                    <td>
                      <span className="ndCellPrimary">{pt.name}</span>
                      <span className="ndCellSub ndTabular">
                        {pt.patient_code}
                        {pt.gender ? ` · ${pt.gender}` : ""}
                      </span>
                    </td>
                    <td>
                      <span className="ndCellPrimary ndTabular">
                        {pt.phone}
                      </span>
                      <span className="ndCellSub">{pt.email}</span>
                    </td>
                    <td className="ndTabular">
                      <span className="ndCellPrimary">
                        {pt.appointment_count || 0} visits
                      </span>
                      <span className="ndCellSub">
                        {pt.last_visit
                          ? `Last: ${pt.last_visit}`
                          : "No visits yet"}
                      </span>
                    </td>
                    <td>
                      <span className="ndCellSub">
                        {pt.completed_treatments || "None recorded"}
                      </span>
                    </td>
                    <td>
                      <div className="ndActionRow">
                        <button
                          type="button"
                          className="ndActionBtn"
                          title="View patient profile & history"
                          aria-label={`View ${pt.name}`}
                          onClick={() => openProfile(pt)}
                        >
                          <Eye size={15} />
                        </button>
                        <button
                          type="button"
                          className="ndActionBtn"
                          title="Edit patient"
                          aria-label={`Edit ${pt.name}`}
                          onClick={() => openEdit(pt)}
                        >
                          <Edit3 size={15} />
                        </button>
                        <button
                          type="button"
                          className="ndActionBtn ndActionBtn--danger"
                          title="Delete patient"
                          aria-label={`Delete ${pt.name}`}
                          onClick={() => setDeleteTarget(pt)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <Pagination
          page={page}
          totalPages={totalPages}
          totalItems={patients.length}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
        />
      </section>

      {/* Patient Profile & History Modal */}
      <Modal
        open={Boolean(detailData)}
        title={detailData?.patient?.name || "Patient Profile"}
        kicker={detailData?.patient?.patient_code || "PATIENT RECORD"}
        size="lg"
        onClose={() => setDetailData(null)}
      >
        {detailData && (
          <div>
            <div className="ndDetailList" style={{ marginBottom: "22px" }}>
              <div className="ndDetailRow">
                <span>Patient Code</span>
                <strong className="ndTabular">
                  {detailData.patient.patient_code}
                </strong>
              </div>
              <div className="ndDetailRow">
                <span>Email</span>
                <strong>{detailData.patient.email}</strong>
              </div>
              <div className="ndDetailRow">
                <span>Phone</span>
                <strong className="ndTabular">
                  {detailData.patient.phone}
                </strong>
              </div>
              <div className="ndDetailRow">
                <span>Date of Birth</span>
                <strong className="ndTabular">
                  {detailData.patient.date_of_birth || "Not provided"}
                </strong>
              </div>
              <div className="ndDetailRow">
                <span>Gender</span>
                <strong>{detailData.patient.gender || "Not provided"}</strong>
              </div>
              <div className="ndDetailRow">
                <span>Address</span>
                <strong>{detailData.patient.address || "Not provided"}</strong>
              </div>
              <div className="ndDetailRow">
                <span>Clinic Notes</span>
                <strong>{detailData.patient.notes || "None"}</strong>
              </div>
            </div>

            <h3
              style={{
                fontSize: "15px",
                color: "var(--nd-navy)",
                marginBottom: "10px",
              }}
            >
              Appointment &amp; Treatment History
            </h3>

            {loadingDetail ? (
              <TableSkeleton rows={3} cols={4} />
            ) : detailData.appointments.length === 0 ? (
              <p className="ndCellSub">
                No appointment or treatment records linked to this patient yet.
              </p>
            ) : (
              <div className="ndTableWrap">
                <table className="ndTable" style={{ minWidth: "500px" }}>
                  <thead>
                    <tr>
                      <th>Booking ID</th>
                      <th>Treatment</th>
                      <th>Doctor</th>
                      <th>Date</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detailData.appointments.map((a) => (
                      <tr key={a.id}>
                        <td className="ndTabular">{a.appointment_id}</td>
                        <td>{a.service}</td>
                        <td>{a.doctor}</td>
                        <td className="ndTabular">
                          {a.appointment_date} · {a.appointment_time}
                        </td>
                        <td>
                          <StatusBadge status={a.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Add / Edit Patient Modal */}
      <Modal
        open={formOpen}
        title={editingId ? "Edit Patient Profile" : "Register New Patient"}
        kicker="PATIENT DIRECTORY"
        onClose={() => setFormOpen(false)}
      >
        <form onSubmit={handleSave}>
          <div className="ndFormGrid">
            <div className="ndField">
              <label htmlFor="pt-name">Full Name</label>
              <input
                id="pt-name"
                value={form.name}
                onChange={(e) =>
                  setForm((f) => ({ ...f, name: e.target.value }))
                }
                required
              />
            </div>

            <div className="ndField">
              <label htmlFor="pt-phone">Phone Number</label>
              <input
                id="pt-phone"
                placeholder="+91 98765 43210"
                value={form.phone}
                onChange={(e) =>
                  setForm((f) => ({ ...f, phone: e.target.value }))
                }
                required
              />
            </div>

            <div className="ndField">
              <label htmlFor="pt-email">Email Address</label>
              <input
                id="pt-email"
                type="email"
                value={form.email}
                onChange={(e) =>
                  setForm((f) => ({ ...f, email: e.target.value }))
                }
                required
              />
            </div>

            <div className="ndField">
              <label htmlFor="pt-dob">Date of Birth</label>
              <input
                id="pt-dob"
                type="date"
                value={form.date_of_birth}
                onChange={(e) =>
                  setForm((f) => ({ ...f, date_of_birth: e.target.value }))
                }
              />
            </div>

            <div className="ndField">
              <label htmlFor="pt-gender">Gender</label>
              <select
                id="pt-gender"
                value={form.gender}
                onChange={(e) =>
                  setForm((f) => ({ ...f, gender: e.target.value }))
                }
              >
                <option value="">Not specified</option>
                <option value="Female">Female</option>
                <option value="Male">Male</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <div className="ndField">
              <label htmlFor="pt-address">Address</label>
              <input
                id="pt-address"
                value={form.address}
                onChange={(e) =>
                  setForm((f) => ({ ...f, address: e.target.value }))
                }
              />
            </div>

            <div className="ndField ndField--full">
              <label htmlFor="pt-notes">Administrative Notes</label>
              <textarea
                id="pt-notes"
                value={form.notes}
                onChange={(e) =>
                  setForm((f) => ({ ...f, notes: e.target.value }))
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
              disabled={saving}
            >
              {saving ? "Saving..." : editingId ? "Update Patient" : "Add Patient"}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Patient Record"
        message={`Remove ${deleteTarget?.name} (${deleteTarget?.patient_code}) from the directory? Existing appointment records will be preserved without a patient link.`}
        confirmLabel="Delete Patient"
        danger
        loading={saving}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
