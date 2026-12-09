import { useEffect, useMemo, useState } from "react";
import {
  Check,
  Edit3,
  Eye,
  EyeOff,
  Plus,
  RefreshCw,
  Search,
  Star,
  Trash2,
  X,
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

const emptyReviewForm = {
  patient_name: "",
  treatment: "",
  rating: 5,
  quote: "",
  status: "Approved",
  is_published: true,
};

export default function ReviewsPage() {
  const { addToast } = useAdminAuth();

  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyReviewForm);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const loadReviews = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== "All") params.set("status", statusFilter);
      const res = await apiRequest(`/api/admin/reviews?${params.toString()}`);
      setReviews(res.reviews || []);
      setPage(1);
    } catch (err) {
      addToast(err.message || "Unable to load reviews.", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReviews();
  }, [statusFilter]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return reviews;
    return reviews.filter((r) =>
      [r.patient_name, r.treatment, r.quote].join(" ").toLowerCase().includes(q)
    );
  }, [reviews, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, page]);

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyReviewForm);
    setFormOpen(true);
  };

  const openEdit = (rev) => {
    setEditingId(rev.id);
    setForm({
      patient_name: rev.patient_name || "",
      treatment: rev.treatment || "",
      rating: Number(rev.rating || 5),
      quote: rev.quote || "",
      status: rev.status || "Pending",
      is_published: Boolean(rev.is_published),
    });
    setFormOpen(true);
  };

  const updateModeration = async (rev, patch, msg) => {
    try {
      const res = await apiRequest(`/api/admin/reviews/${rev.id}`, {
        method: "PATCH",
        body: patch,
      });
      setReviews((prev) =>
        prev.map((item) => (item.id === rev.id ? res.review : item))
      );
      addToast(msg, "success");
    } catch (err) {
      addToast(err.message || "Failed to update review.", "error");
    }
  };

  const handleSave = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...form,
        rating: Number(form.rating),
        is_published: form.status === "Approved" ? form.is_published : false,
      };
      if (editingId) {
        const res = await apiRequest(`/api/admin/reviews/${editingId}`, {
          method: "PATCH",
          body: payload,
        });
        setReviews((prev) =>
          prev.map((r) => (r.id === editingId ? res.review : r))
        );
        addToast("Review updated.", "success");
      } else {
        const res = await apiRequest("/api/admin/reviews", {
          method: "POST",
          body: payload,
        });
        setReviews((prev) => [res.review, ...prev]);
        addToast("Review added.", "success");
      }
      setFormOpen(false);
    } catch (err) {
      addToast(err.message || "Could not save review.", "error");
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await apiRequest(`/api/admin/reviews/${deleteTarget.id}`, {
        method: "DELETE",
      });
      setReviews((prev) => prev.filter((r) => r.id !== deleteTarget.id));
      setDeleteTarget(null);
      addToast("Review deleted.", "info");
    } catch (err) {
      addToast(err.message || "Unable to delete review.", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="ndPageHeader">
        <div>
          <h1>Patient Reviews Management</h1>
          <p>
            Moderate patient testimonials, manage star ratings, and control
            which reviews are approved and published on the public website.
          </p>
        </div>
        <div className="ndHeaderActions">
          <button
            type="button"
            className="ndBtn ndBtn--secondary"
            onClick={loadReviews}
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
            Add Review
          </button>
        </div>
      </div>

      <section className="ndPanel">
        <div className="ndToolbar">
          <div className="ndFilterGroup">
            <div className="ndSearchBox">
              <Search size={15} />
              <input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search patient name, treatment, or quote..."
                aria-label="Search reviews"
              />
            </div>

            <select
              className="ndSelect"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter reviews by moderation status"
            >
              <option value="All">All Moderation States</option>
              <option value="Pending">Pending</option>
              <option value="Approved">Approved</option>
              <option value="Rejected">Rejected</option>
            </select>
          </div>
        </div>

        {loading ? (
          <TableSkeleton rows={5} cols={6} />
        ) : paged.length === 0 ? (
          <EmptyState
            icon={Star}
            title="No matching reviews"
            description="Only approved and published reviews appear on the public NOVADENT Reviews page."
          />
        ) : (
          <div className="ndTableWrap">
            <table className="ndTable">
              <thead>
                <tr>
                  <th>Patient</th>
                  <th>Rating</th>
                  <th>Review Quote</th>
                  <th>Moderation</th>
                  <th>Visibility</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {paged.map((rev) => (
                  <tr key={rev.id}>
                    <td>
                      <span className="ndCellPrimary">{rev.patient_name}</span>
                      <span className="ndCellSub">{rev.treatment}</span>
                      {rev.created_at && (
                        <span className="ndCellSub ndTabular">
                          {String(rev.created_at).slice(0, 10)}
                        </span>
                      )}
                    </td>
                    <td>
                      <div
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "3px",
                          color: "#d97706",
                        }}
                        aria-label={`${rev.rating} out of 5 stars`}
                      >
                        {[1, 2, 3, 4, 5].map((n) => (
                          <Star
                            key={n}
                            size={14}
                            fill={n <= rev.rating ? "currentColor" : "none"}
                          />
                        ))}
                      </div>
                    </td>
                    <td style={{ maxWidth: "360px" }}>
                      <span className="ndCellSub" style={{ color: "var(--nd-text)" }}>
                        “{rev.quote}”
                      </span>
                    </td>
                    <td>
                      <StatusBadge status={rev.status} />
                    </td>
                    <td>
                      <StatusBadge
                        status={rev.is_published ? "Published" : "Draft"}
                      />
                    </td>
                    <td>
                      <div className="ndActionRow">
                        {rev.status !== "Approved" && (
                          <button
                            type="button"
                            className="ndActionBtn"
                            title="Approve and publish"
                            aria-label={`Approve review from ${rev.patient_name}`}
                            onClick={() =>
                              updateModeration(
                                rev,
                                { status: "Approved", is_published: true },
                                "Review approved and published."
                              )
                            }
                          >
                            <Check size={15} />
                          </button>
                        )}
                        {rev.status !== "Rejected" && (
                          <button
                            type="button"
                            className="ndActionBtn"
                            title="Reject review"
                            aria-label={`Reject review from ${rev.patient_name}`}
                            onClick={() =>
                              updateModeration(
                                rev,
                                { status: "Rejected", is_published: false },
                                "Review marked as rejected."
                              )
                            }
                          >
                            <X size={15} />
                          </button>
                        )}
                        {rev.status === "Approved" && (
                          <button
                            type="button"
                            className="ndActionBtn"
                            title={
                              rev.is_published
                                ? "Unpublish from public site"
                                : "Publish on public site"
                            }
                            aria-label={`Toggle publish for ${rev.patient_name}`}
                            onClick={() =>
                              updateModeration(
                                rev,
                                { is_published: !rev.is_published },
                                rev.is_published
                                  ? "Review unpublished."
                                  : "Review published on public website."
                              )
                            }
                          >
                            {rev.is_published ? (
                              <EyeOff size={15} />
                            ) : (
                              <Eye size={15} />
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          className="ndActionBtn"
                          title="Edit review"
                          aria-label={`Edit review from ${rev.patient_name}`}
                          onClick={() => openEdit(rev)}
                        >
                          <Edit3 size={15} />
                        </button>
                        <button
                          type="button"
                          className="ndActionBtn ndActionBtn--danger"
                          title="Delete review"
                          aria-label={`Delete review from ${rev.patient_name}`}
                          onClick={() => setDeleteTarget(rev)}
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
          totalItems={filtered.length}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
        />
      </section>

      <Modal
        open={formOpen}
        title={editingId ? "Edit Patient Review" : "Add Patient Review"}
        kicker="REVIEW MODERATION"
        onClose={() => setFormOpen(false)}
      >
        <form onSubmit={handleSave}>
          <div className="ndFormGrid">
            <div className="ndField">
              <label htmlFor="rev-name">Patient Name</label>
              <input
                id="rev-name"
                value={form.patient_name}
                onChange={(e) =>
                  setForm((f) => ({ ...f, patient_name: e.target.value }))
                }
                required
              />
            </div>

            <div className="ndField">
              <label htmlFor="rev-treatment">Treatment</label>
              <input
                id="rev-treatment"
                placeholder="Smile Makeover"
                value={form.treatment}
                onChange={(e) =>
                  setForm((f) => ({ ...f, treatment: e.target.value }))
                }
                required
              />
            </div>

            <div className="ndField">
              <label htmlFor="rev-rating">Rating (1 to 5)</label>
              <select
                id="rev-rating"
                value={form.rating}
                onChange={(e) =>
                  setForm((f) => ({ ...f, rating: Number(e.target.value) }))
                }
              >
                {[5, 4, 3, 2, 1].map((r) => (
                  <option key={r} value={r}>
                    {r} {r === 1 ? "Star" : "Stars"}
                  </option>
                ))}
              </select>
            </div>

            <div className="ndField">
              <label htmlFor="rev-status">Moderation Status</label>
              <select
                id="rev-status"
                value={form.status}
                onChange={(e) => {
                  const st = e.target.value;
                  setForm((f) => ({
                    ...f,
                    status: st,
                    is_published: st === "Approved" ? f.is_published : false,
                  }));
                }}
              >
                <option value="Pending">Pending</option>
                <option value="Approved">Approved</option>
                <option value="Rejected">Rejected</option>
              </select>
            </div>

            <div className="ndField ndField--full">
              <label htmlFor="rev-pub">Public Website Visibility</label>
              <select
                id="rev-pub"
                disabled={form.status !== "Approved"}
                value={form.is_published && form.status === "Approved" ? "yes" : "no"}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    is_published: e.target.value === "yes",
                  }))
                }
              >
                <option value="yes">Published on website</option>
                <option value="no">Hidden (Draft / Unapproved)</option>
              </select>
            </div>

            <div className="ndField ndField--full">
              <label htmlFor="rev-quote">Patient Quote</label>
              <textarea
                id="rev-quote"
                value={form.quote}
                onChange={(e) =>
                  setForm((f) => ({ ...f, quote: e.target.value }))
                }
                required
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
              onClick={() => setFormOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="ndBtn ndBtn--primary"
              disabled={saving}
            >
              {saving ? "Saving..." : editingId ? "Update Review" : "Add Review"}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Review"
        message={`Delete the review from ${deleteTarget?.patient_name}? This will permanently remove it from the database and public site.`}
        confirmLabel="Delete Review"
        danger
        loading={saving}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
