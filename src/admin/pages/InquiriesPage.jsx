import { useEffect, useMemo, useState } from "react";
import {
  Eye,
  MessageSquare,
  RefreshCw,
  Search,
  Trash2,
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
const STATUS_OPTIONS = ["New", "Read", "In Progress", "Resolved"];

export default function InquiriesPage() {
  const { addToast } = useAdminAuth();

  const [inquiries, setInquiries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [page, setPage] = useState(1);

  const [selected, setSelected] = useState(null);
  const [editStatus, setEditStatus] = useState("New");
  const [editNotes, setEditNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const loadInquiries = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set("q", query.trim());
      if (statusFilter !== "All") params.set("status", statusFilter);
      const res = await apiRequest(`/api/admin/inquiries?${params.toString()}`);
      setInquiries(res.inquiries || []);
      setPage(1);
    } catch (err) {
      addToast(err.message || "Unable to load contact inquiries.", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInquiries();
  }, [statusFilter]);

  const totalPages = Math.max(1, Math.ceil(inquiries.length / PAGE_SIZE));
  const paged = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return inquiries.slice(start, start + PAGE_SIZE);
  }, [inquiries, page]);

  const openDetail = (inq) => {
    setSelected(inq);
    setEditStatus(inq.status || "New");
    setEditNotes(inq.admin_notes || "");
  };

  const quickUpdateStatus = async (inq, nextStatus) => {
    try {
      const res = await apiRequest(`/api/admin/inquiries/${inq.id}`, {
        method: "PATCH",
        body: { status: nextStatus },
      });
      setInquiries((prev) =>
        prev.map((item) => (item.id === inq.id ? res.inquiry : item))
      );
      addToast(`Inquiry marked as ${nextStatus}.`, "success");
    } catch (err) {
      addToast(err.message || "Failed to update inquiry.", "error");
    }
  };

  const saveDetail = async (event) => {
    event.preventDefault();
    if (!selected) return;
    setSaving(true);
    try {
      const res = await apiRequest(`/api/admin/inquiries/${selected.id}`, {
        method: "PATCH",
        body: {
          status: editStatus,
          admin_notes: editNotes,
        },
      });
      setInquiries((prev) =>
        prev.map((item) => (item.id === selected.id ? res.inquiry : item))
      );
      setSelected(null);
      addToast("Inquiry updated.", "success");
    } catch (err) {
      addToast(err.message || "Could not update inquiry.", "error");
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await apiRequest(`/api/admin/inquiries/${deleteTarget.id}`, {
        method: "DELETE",
      });
      setInquiries((prev) => prev.filter((i) => i.id !== deleteTarget.id));
      setDeleteTarget(null);
      addToast("Inquiry deleted.", "info");
    } catch (err) {
      addToast(err.message || "Unable to delete inquiry.", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="ndPageHeader">
        <div>
          <h1>Contact Inquiries</h1>
          <p>
            Review patient enquiries submitted through the NOVADENT Contact page
            and track follow-up resolution.
          </p>
        </div>
        <div className="ndHeaderActions">
          <button
            type="button"
            className="ndBtn ndBtn--secondary"
            onClick={loadInquiries}
            disabled={loading}
          >
            <RefreshCw size={15} />
            Refresh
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
                loadInquiries();
              }}
            >
              <Search size={15} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search patient name, email, phone, or subject..."
                aria-label="Search inquiries"
              />
            </form>

            <select
              className="ndSelect"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter inquiries by status"
            >
              <option value="All">All Statuses</option>
              {STATUS_OPTIONS.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
        </div>

        {loading ? (
          <TableSkeleton rows={5} cols={6} />
        ) : paged.length === 0 ? (
          <EmptyState
            icon={MessageSquare}
            title="No contact inquiries yet"
            description="When visitors submit the Contact page enquiry form, their messages appear here immediately."
          />
        ) : (
          <div className="ndTableWrap">
            <table className="ndTable">
              <thead>
                <tr>
                  <th>Patient</th>
                  <th>Subject &amp; Message</th>
                  <th>Submitted</th>
                  <th>Status</th>
                  <th>Quick Update</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {paged.map((inq) => (
                  <tr key={inq.id}>
                    <td>
                      <span className="ndCellPrimary">{inq.name}</span>
                      <span className="ndCellSub ndTabular">{inq.phone}</span>
                      {inq.email && <span className="ndCellSub">{inq.email}</span>}
                    </td>
                    <td style={{ maxWidth: "340px" }}>
                      <span className="ndCellPrimary">{inq.subject}</span>
                      <span
                        className="ndCellSub"
                        style={{
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {inq.message}
                      </span>
                    </td>
                    <td className="ndTabular">
                      <span className="ndCellSub">
                        {String(inq.created_at || "").slice(0, 16)}
                      </span>
                    </td>
                    <td>
                      <StatusBadge status={inq.status} />
                    </td>
                    <td>
                      <select
                        className="ndSelect"
                        aria-label={`Change status for ${inq.name}`}
                        value={inq.status}
                        onChange={(e) => quickUpdateStatus(inq, e.target.value)}
                      >
                        {STATUS_OPTIONS.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <div className="ndActionRow">
                        <button
                          type="button"
                          className="ndActionBtn"
                          title="Inspect inquiry"
                          aria-label={`View inquiry from ${inq.name}`}
                          onClick={() => openDetail(inq)}
                        >
                          <Eye size={15} />
                        </button>
                        <button
                          type="button"
                          className="ndActionBtn ndActionBtn--danger"
                          title="Delete inquiry"
                          aria-label={`Delete inquiry from ${inq.name}`}
                          onClick={() => setDeleteTarget(inq)}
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
          totalItems={inquiries.length}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
        />
      </section>

      <Modal
        open={Boolean(selected)}
        title={selected?.subject || "Contact Inquiry"}
        kicker={selected?.inquiry_code || "PATIENT ENQUIRY"}
        onClose={() => setSelected(null)}
      >
        {selected && (
          <form onSubmit={saveDetail}>
            <div className="ndDetailList" style={{ marginBottom: "18px" }}>
              <div className="ndDetailRow">
                <span>Patient Name</span>
                <strong>{selected.name}</strong>
              </div>
              <div className="ndDetailRow">
                <span>Phone</span>
                <strong className="ndTabular">{selected.phone}</strong>
              </div>
              <div className="ndDetailRow">
                <span>Email</span>
                <strong>{selected.email || "Not provided"}</strong>
              </div>
              <div className="ndDetailRow">
                <span>Submitted At</span>
                <strong className="ndTabular">{selected.created_at}</strong>
              </div>
              <div className="ndDetailRow">
                <span>Message</span>
                <strong style={{ maxWidth: "360px", whiteSpace: "pre-wrap" }}>
                  {selected.message}
                </strong>
              </div>
            </div>

            <div className="ndFormGrid">
              <div className="ndField ndField--full">
                <label htmlFor="inq-status">Status</label>
                <select
                  id="inq-status"
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value)}
                >
                  {STATUS_OPTIONS.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div className="ndField ndField--full">
                <label htmlFor="inq-notes">Internal Follow-up Notes</label>
                <textarea
                  id="inq-notes"
                  placeholder="Add notes on phone follow-up or clinic response..."
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                />
              </div>
            </div>

            <div
              className="ndHeaderActions"
              style={{ marginTop: "18px", justifyContent: "flex-end" }}
            >
              <button
                type="button"
                className="ndBtn ndBtn--secondary"
                onClick={() => setSelected(null)}
              >
                Close
              </button>
              <button
                type="submit"
                className="ndBtn ndBtn--primary"
                disabled={saving}
              >
                {saving ? "Saving..." : "Save Inquiry Update"}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Contact Inquiry"
        message={`Delete the inquiry from ${deleteTarget?.name} ("${deleteTarget?.subject}")? This cannot be undone.`}
        confirmLabel="Delete Inquiry"
        danger
        loading={saving}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
