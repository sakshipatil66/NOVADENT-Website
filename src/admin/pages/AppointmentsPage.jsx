import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  Download,
  Eye,
  RefreshCw,
  Search,
  Trash2,
  XCircle,
} from "lucide-react";
import { apiRequest, downloadCsv } from "../api/adminClient";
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
const DEFAULT_TIME_SLOTS = [
  "10:00 AM",
  "11:00 AM",
  "12:00 PM",
  "02:00 PM",
  "03:00 PM",
  "04:00 PM",
  "05:00 PM",
];

const emptyNewForm = {
  patient_name: "",
  email: "",
  phone: "",
  service: "",
  doctor: "Any available doctor",
  appointment_date: "",
  appointment_time: "",
  status: "Confirmed",
  message: "",
};

export default function AppointmentsPage() {
  const { addToast } = useAdminAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [appointments, setAppointments] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [services, setServices] = useState([]);
  const [slotOptions, setSlotOptions] = useState(DEFAULT_TIME_SLOTS);
  const [loading, setLoading] = useState(true);

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [doctorFilter, setDoctorFilter] = useState("All");
  const [serviceFilter, setServiceFilter] = useState("All");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sortBy, setSortBy] = useState("created_at");
  const [sortDir, setSortDir] = useState("desc");
  const [page, setPage] = useState(1);

  const [detailItem, setDetailItem] = useState(null);
  const [rescheduleItem, setRescheduleItem] = useState(null);
  const [rescheduleForm, setRescheduleForm] = useState({
    appointment_date: "",
    appointment_time: "",
    doctor: "",
    notifyPatient: true,
  });

  const [createOpen, setCreateOpen] = useState(false);
  const [newForm, setNewForm] = useState(emptyNewForm);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);

  const loadMeta = async () => {
    try {
      const [docRes, svcRes, setRes] = await Promise.all([
        apiRequest("/api/admin/doctors"),
        apiRequest("/api/admin/services"),
        apiRequest("/api/admin/settings"),
      ]);
      setDoctors(docRes.doctors || []);
      setServices(svcRes.services || []);
      const rawSlots = setRes?.settings?.appointmentSlots;
      if (rawSlots) {
        const parsed = String(rawSlots)
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        if (parsed.length > 0) setSlotOptions(parsed);
      }
    } catch {
      // Non-fatal
    }
  };

  const loadAppointments = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set("q", query.trim());
      if (statusFilter !== "All") params.set("status", statusFilter);
      if (doctorFilter !== "All") params.set("doctor", doctorFilter);
      if (serviceFilter !== "All") params.set("service", serviceFilter);
      if (dateFrom) params.set("dateFrom", dateFrom);
      if (dateTo) params.set("dateTo", dateTo);
      params.set("sortBy", sortBy);
      params.set("sortDir", sortDir);

      const res = await apiRequest(
        `/api/admin/appointments?${params.toString()}`
      );
      setAppointments(res.appointments || []);
      setPage(1);
    } catch (err) {
      addToast(err.message || "Unable to fetch appointments.", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMeta();
  }, []);

  useEffect(() => {
    loadAppointments();
  }, [statusFilter, doctorFilter, serviceFilter, dateFrom, dateTo, sortBy, sortDir]);

  useEffect(() => {
    if (searchParams.get("new") === "1") {
      setCreateOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const totalPages = Math.max(1, Math.ceil(appointments.length / PAGE_SIZE));
  const pagedAppointments = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return appointments.slice(start, start + PAGE_SIZE);
  }, [appointments, page]);

  const handleStatusChange = async (appt, nextStatus) => {
    try {
      const res = await apiRequest(`/api/admin/appointments/${appt.id}`, {
        method: "PATCH",
        body: { status: nextStatus, notifyPatient: true },
      });
      setAppointments((prev) =>
        prev.map((row) => (row.id === appt.id ? res.appointment : row))
      );
      if (detailItem?.id === appt.id) {
        setDetailItem(res.appointment);
      }
      addToast(`Appointment marked ${nextStatus}.`, "success");
    } catch (err) {
      addToast(err.message || "Unable to update appointment.", "error");
    }
  };

  const openReschedule = (appt) => {
    setRescheduleItem(appt);
    setRescheduleForm({
      appointment_date: appt.appointment_date,
      appointment_time: appt.appointment_time,
      doctor: appt.doctor,
      notifyPatient: true,
    });
  };

  const submitReschedule = async (event) => {
    event.preventDefault();
    if (!rescheduleItem) return;
    setSaving(true);
    try {
      const res = await apiRequest(
        `/api/admin/appointments/${rescheduleItem.id}`,
        {
          method: "PATCH",
          body: {
            appointment_date: rescheduleForm.appointment_date,
            appointment_time: rescheduleForm.appointment_time,
            doctor: rescheduleForm.doctor,
            notifyPatient: rescheduleForm.notifyPatient,
          },
        }
      );
      setAppointments((prev) =>
        prev.map((r) => (r.id === rescheduleItem.id ? res.appointment : r))
      );
      if (detailItem?.id === rescheduleItem.id) {
        setDetailItem(res.appointment);
      }
      setRescheduleItem(null);
      addToast("Appointment rescheduled.", "success");
    } catch (err) {
      addToast(err.message || "Failed to reschedule appointment.", "error");
    } finally {
      setSaving(false);
    }
  };

  const submitCreate = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest("/api/admin/appointments", {
        method: "POST",
        body: newForm,
      });
      setAppointments((prev) => [res.appointment, ...prev]);
      setCreateOpen(false);
      setNewForm(emptyNewForm);
      addToast("Appointment created and linked to patient directory.", "success");
    } catch (err) {
      addToast(err.message || "Could not create appointment.", "error");
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await apiRequest(`/api/admin/appointments/${deleteTarget.id}`, {
        method: "DELETE",
      });
      setAppointments((prev) => prev.filter((a) => a.id !== deleteTarget.id));
      if (detailItem?.id === deleteTarget.id) setDetailItem(null);
      setDeleteTarget(null);
      addToast("Appointment deleted.", "info");
    } catch (err) {
      addToast(err.message || "Unable to delete appointment.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleExport = async () => {
    try {
      const params = new URLSearchParams();
      if (statusFilter !== "All") params.set("status", statusFilter);
      await downloadCsv(
        `/api/admin/appointments/export?${params.toString()}`,
        "novadent-appointments.csv"
      );
      addToast("Appointments CSV downloaded.", "success");
    } catch (err) {
      addToast(err.message || "CSV export failed.", "error");
    }
  };

  return (
    <div>
      <div className="ndPageHeader">
        <div>
          <h1>Appointment Management</h1>
          <p>
            Review website bookings, confirm or reschedule visits, add manual
            appointments, and export CSV records.
          </p>
        </div>
        <div className="ndHeaderActions">
          <button
            type="button"
            className="ndBtn ndBtn--secondary"
            onClick={loadAppointments}
            disabled={loading}
          >
            <RefreshCw size={15} />
            Refresh
          </button>
          <button
            type="button"
            className="ndBtn ndBtn--secondary"
            onClick={handleExport}
          >
            <Download size={15} />
            Export CSV
          </button>
          <button
            type="button"
            className="ndBtn ndBtn--primary"
            onClick={() => setCreateOpen(true)}
          >
            <CalendarPlus size={15} />
            Add Appointment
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
                loadAppointments();
              }}
            >
              <Search size={15} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search name, email, phone, or ID..."
                aria-label="Search appointments"
              />
            </form>

            <select
              className="ndSelect"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by status"
            >
              <option value="All">All Statuses</option>
              <option value="Pending">Pending</option>
              <option value="Confirmed">Confirmed</option>
              <option value="Completed">Completed</option>
              <option value="Cancelled">Cancelled</option>
            </select>

            <select
              className="ndSelect"
              value={doctorFilter}
              onChange={(e) => setDoctorFilter(e.target.value)}
              aria-label="Filter by doctor"
            >
              <option value="All">All Doctors</option>
              <option value="Any available doctor">Any available doctor</option>
              {doctors.map((d) => (
                <option key={d.id} value={d.name}>
                  {d.name}
                </option>
              ))}
            </select>

            <select
              className="ndSelect"
              value={serviceFilter}
              onChange={(e) => setServiceFilter(e.target.value)}
              aria-label="Filter by service"
            >
              <option value="All">All Treatments</option>
              {services.map((s) => (
                <option key={s.id} value={s.title}>
                  {s.title}
                </option>
              ))}
            </select>

            <input
              type="date"
              className="ndInput"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              aria-label="Filter from date"
              title="From date"
            />
            <input
              type="date"
              className="ndInput"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              aria-label="Filter to date"
              title="To date"
            />

            <select
              className="ndSelect"
              value={`${sortBy}:${sortDir}`}
              onChange={(e) => {
                const [col, dir] = e.target.value.split(":");
                setSortBy(col);
                setSortDir(dir);
              }}
              aria-label="Sort appointments"
            >
              <option value="created_at:desc">Newest First</option>
              <option value="appointment_date:asc">Date (Earliest)</option>
              <option value="appointment_date:desc">Date (Latest)</option>
              <option value="patient_name:asc">Patient Name (A–Z)</option>
              <option value="status:asc">Status</option>
            </select>
          </div>
        </div>

        {loading ? (
          <TableSkeleton rows={6} cols={6} />
        ) : pagedAppointments.length === 0 ? (
          <EmptyState
            icon={CalendarDays}
            title="No matching appointments"
            description="Adjust your search or filters, or schedule a new appointment manually."
            action={
              <button
                type="button"
                className="ndBtn ndBtn--primary"
                onClick={() => setCreateOpen(true)}
              >
                <CalendarPlus size={15} />
                Add Appointment
              </button>
            }
          />
        ) : (
          <div className="ndTableWrap">
            <table className="ndTable">
              <thead>
                <tr>
                  <th>Patient</th>
                  <th>Contact</th>
                  <th>Treatment &amp; Doctor</th>
                  <th>Date &amp; Time</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {pagedAppointments.map((appt) => (
                  <tr key={appt.id}>
                    <td>
                      <span className="ndCellPrimary">{appt.patient_name}</span>
                      <span className="ndCellSub ndTabular">
                        {appt.appointment_id} · {appt.source}
                      </span>
                    </td>
                    <td>
                      <span className="ndCellPrimary ndTabular">
                        {appt.phone}
                      </span>
                      <span className="ndCellSub">{appt.email}</span>
                    </td>
                    <td>
                      <span className="ndCellPrimary">{appt.service}</span>
                      <span className="ndCellSub">{appt.doctor}</span>
                    </td>
                    <td className="ndTabular">
                      <span className="ndCellPrimary">
                        {appt.appointment_date}
                      </span>
                      <span className="ndCellSub">{appt.appointment_time}</span>
                    </td>
                    <td>
                      <StatusBadge status={appt.status} />
                    </td>
                    <td>
                      <div className="ndActionRow">
                        <button
                          type="button"
                          className="ndActionBtn"
                          title="View details"
                          aria-label={`View ${appt.patient_name}`}
                          onClick={() => setDetailItem(appt)}
                        >
                          <Eye size={15} />
                        </button>

                        {appt.status !== "Confirmed" &&
                          appt.status !== "Completed" && (
                            <button
                              type="button"
                              className="ndActionBtn"
                              title="Confirm appointment"
                              aria-label={`Confirm ${appt.patient_name}`}
                              onClick={() =>
                                handleStatusChange(appt, "Confirmed")
                              }
                            >
                              <CheckCircle2 size={15} />
                            </button>
                          )}

                        <button
                          type="button"
                          className="ndActionBtn"
                          title="Reschedule"
                          aria-label={`Reschedule ${appt.patient_name}`}
                          onClick={() => openReschedule(appt)}
                        >
                          <CalendarClock size={15} />
                        </button>

                        {appt.status !== "Cancelled" &&
                          appt.status !== "Completed" && (
                            <button
                              type="button"
                              className="ndActionBtn ndActionBtn--danger"
                              title="Cancel appointment"
                              aria-label={`Cancel ${appt.patient_name}`}
                              onClick={() =>
                                handleStatusChange(appt, "Cancelled")
                              }
                            >
                              <XCircle size={15} />
                            </button>
                          )}

                        <button
                          type="button"
                          className="ndActionBtn ndActionBtn--danger"
                          title="Delete appointment"
                          aria-label={`Delete ${appt.patient_name}`}
                          onClick={() => setDeleteTarget(appt)}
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
          totalItems={appointments.length}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
        />
      </section>

      {/* Detail Modal */}
      <Modal
        open={Boolean(detailItem)}
        title={detailItem?.patient_name || "Appointment Details"}
        kicker="APPOINTMENT RECORD"
        onClose={() => setDetailItem(null)}
      >
        {detailItem && (
          <>
            <div className="ndDetailList">
              <div className="ndDetailRow">
                <span>Appointment ID</span>
                <strong className="ndTabular">{detailItem.appointment_id}</strong>
              </div>
              <div className="ndDetailRow">
                <span>Patient Name</span>
                <strong>{detailItem.patient_name}</strong>
              </div>
              <div className="ndDetailRow">
                <span>Email</span>
                <strong>{detailItem.email}</strong>
              </div>
              <div className="ndDetailRow">
                <span>Phone</span>
                <strong className="ndTabular">{detailItem.phone}</strong>
              </div>
              <div className="ndDetailRow">
                <span>Treatment / Service</span>
                <strong>{detailItem.service}</strong>
              </div>
              <div className="ndDetailRow">
                <span>Preferred Doctor</span>
                <strong>{detailItem.doctor}</strong>
              </div>
              <div className="ndDetailRow">
                <span>Appointment Date</span>
                <strong className="ndTabular">
                  {detailItem.appointment_date}
                </strong>
              </div>
              <div className="ndDetailRow">
                <span>Appointment Time</span>
                <strong className="ndTabular">
                  {detailItem.appointment_time}
                </strong>
              </div>
              <div className="ndDetailRow">
                <span>Status</span>
                <StatusBadge status={detailItem.status} />
              </div>
              <div className="ndDetailRow">
                <span>Patient Note</span>
                <strong>{detailItem.message || "No additional note"}</strong>
              </div>
            </div>

            <div
              className="ndHeaderActions"
              style={{ marginTop: "20px", justifyContent: "flex-end" }}
            >
              <button
                type="button"
                className="ndBtn ndBtn--secondary"
                onClick={() => openReschedule(detailItem)}
              >
                Reschedule
              </button>
              {detailItem.status !== "Confirmed" && (
                <button
                  type="button"
                  className="ndBtn ndBtn--accent"
                  onClick={() => handleStatusChange(detailItem, "Confirmed")}
                >
                  Confirm
                </button>
              )}
              {detailItem.status !== "Completed" && (
                <button
                  type="button"
                  className="ndBtn ndBtn--primary"
                  onClick={() => handleStatusChange(detailItem, "Completed")}
                >
                  Mark Completed
                </button>
              )}
              {detailItem.status !== "Cancelled" && (
                <button
                  type="button"
                  className="ndBtn ndBtn--danger"
                  onClick={() => handleStatusChange(detailItem, "Cancelled")}
                >
                  Cancel
                </button>
              )}
            </div>
          </>
        )}
      </Modal>

      {/* Reschedule Modal */}
      <Modal
        open={Boolean(rescheduleItem)}
        title="Reschedule Appointment"
        kicker={rescheduleItem?.appointment_id}
        size="sm"
        onClose={() => setRescheduleItem(null)}
      >
        <form onSubmit={submitReschedule}>
          <div className="ndFormGrid">
            <div className="ndField ndField--full">
              <label htmlFor="resched-date">New Date</label>
              <input
                id="resched-date"
                type="date"
                value={rescheduleForm.appointment_date}
                onChange={(e) =>
                  setRescheduleForm((f) => ({
                    ...f,
                    appointment_date: e.target.value,
                  }))
                }
                required
              />
            </div>

            <div className="ndField ndField--full">
              <label htmlFor="resched-time">New Time Slot</label>
              <select
                id="resched-time"
                value={rescheduleForm.appointment_time}
                onChange={(e) =>
                  setRescheduleForm((f) => ({
                    ...f,
                    appointment_time: e.target.value,
                  }))
                }
                required
              >
                <option value="">Select time</option>
                {slotOptions.map((slot) => (
                  <option key={slot} value={slot}>
                    {slot}
                  </option>
                ))}
              </select>
            </div>

            <div className="ndField ndField--full">
              <label htmlFor="resched-doc">Assigned Doctor</label>
              <select
                id="resched-doc"
                value={rescheduleForm.doctor}
                onChange={(e) =>
                  setRescheduleForm((f) => ({ ...f, doctor: e.target.value }))
                }
              >
                <option value="Any available doctor">
                  Any available doctor
                </option>
                {doctors.map((d) => (
                  <option key={d.id} value={d.name}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div
            className="ndHeaderActions"
            style={{ marginTop: "20px", justifyContent: "flex-end" }}
          >
            <button
              type="button"
              className="ndBtn ndBtn--secondary"
              onClick={() => setRescheduleItem(null)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="ndBtn ndBtn--primary"
              disabled={saving}
            >
              {saving ? "Saving..." : "Save Schedule"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Manual Create Modal */}
      <Modal
        open={createOpen}
        title="Schedule Appointment Manually"
        kicker="NEW BOOKING"
        onClose={() => setCreateOpen(false)}
      >
        <form onSubmit={submitCreate}>
          <div className="ndFormGrid">
            <div className="ndField">
              <label htmlFor="new-appt-name">Patient Name</label>
              <input
                id="new-appt-name"
                value={newForm.patient_name}
                onChange={(e) =>
                  setNewForm((f) => ({ ...f, patient_name: e.target.value }))
                }
                required
              />
            </div>

            <div className="ndField">
              <label htmlFor="new-appt-phone">Phone Number</label>
              <input
                id="new-appt-phone"
                placeholder="+91 98765 43210"
                value={newForm.phone}
                onChange={(e) =>
                  setNewForm((f) => ({ ...f, phone: e.target.value }))
                }
                required
              />
            </div>

            <div className="ndField">
              <label htmlFor="new-appt-email">Email Address</label>
              <input
                id="new-appt-email"
                type="email"
                value={newForm.email}
                onChange={(e) =>
                  setNewForm((f) => ({ ...f, email: e.target.value }))
                }
                required
              />
            </div>

            <div className="ndField">
              <label htmlFor="new-appt-service">Dental Service</label>
              <select
                id="new-appt-service"
                value={newForm.service}
                onChange={(e) =>
                  setNewForm((f) => ({ ...f, service: e.target.value }))
                }
                required
              >
                <option value="">Select service</option>
                {services.map((s) => (
                  <option key={s.id} value={s.title}>
                    {s.title}
                  </option>
                ))}
                <option value="General Dental Care">General Dental Care</option>
              </select>
            </div>

            <div className="ndField">
              <label htmlFor="new-appt-doctor">Doctor</label>
              <select
                id="new-appt-doctor"
                value={newForm.doctor}
                onChange={(e) =>
                  setNewForm((f) => ({ ...f, doctor: e.target.value }))
                }
              >
                <option value="Any available doctor">
                  Any available doctor
                </option>
                {doctors.map((d) => (
                  <option key={d.id} value={d.name}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="ndField">
              <label htmlFor="new-appt-status">Initial Status</label>
              <select
                id="new-appt-status"
                value={newForm.status}
                onChange={(e) =>
                  setNewForm((f) => ({ ...f, status: e.target.value }))
                }
              >
                <option value="Confirmed">Confirmed</option>
                <option value="Pending">Pending</option>
                <option value="Completed">Completed</option>
              </select>
            </div>

            <div className="ndField">
              <label htmlFor="new-appt-date">Date</label>
              <input
                id="new-appt-date"
                type="date"
                value={newForm.appointment_date}
                onChange={(e) =>
                  setNewForm((f) => ({
                    ...f,
                    appointment_date: e.target.value,
                  }))
                }
                required
              />
            </div>

            <div className="ndField">
              <label htmlFor="new-appt-time">Time Slot</label>
              <select
                id="new-appt-time"
                value={newForm.appointment_time}
                onChange={(e) =>
                  setNewForm((f) => ({
                    ...f,
                    appointment_time: e.target.value,
                  }))
                }
                required
              >
                <option value="">Select time</option>
                {slotOptions.map((slot) => (
                  <option key={slot} value={slot}>
                    {slot}
                  </option>
                ))}
              </select>
            </div>

            <div className="ndField ndField--full">
              <label htmlFor="new-appt-msg">Notes (Optional)</label>
              <textarea
                id="new-appt-msg"
                value={newForm.message}
                onChange={(e) =>
                  setNewForm((f) => ({ ...f, message: e.target.value }))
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
              onClick={() => setCreateOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="ndBtn ndBtn--primary"
              disabled={saving}
            >
              {saving ? "Creating..." : "Save Appointment"}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Appointment"
        message={`Remove appointment ${deleteTarget?.appointment_id} for ${deleteTarget?.patient_name}? This cannot be undone.`}
        confirmLabel="Delete Appointment"
        danger
        loading={saving}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
