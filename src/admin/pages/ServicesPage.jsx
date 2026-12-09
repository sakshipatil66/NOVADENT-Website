import { useEffect, useMemo, useState } from "react";
import {
  Clock3,
  Edit3,
  Eye,
  EyeOff,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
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

const GALLERY_PRESETS = [
  "/images/gallery/gallery-01.jpg",
  "/images/gallery/gallery-02.jpg",
  "/images/gallery/gallery-03.jpg",
  "/images/gallery/gallery-04.jpg",
  "/images/gallery/gallery-05.jpg",
  "/images/gallery/gallery-06.jpg",
  "/images/gallery/gallery-07.jpg",
  "/images/gallery/gallery-08.jpg",
];

const emptyServiceForm = {
  title: "",
  category: "PREVENTIVE CARE",
  duration: "30–45 MIN",
  price: "Price on consultation",
  image: "/images/gallery/gallery-01.jpg",
  image_alt: "",
  description: "",
  tags: "",
  is_published: true,
};

export default function ServicesPage() {
  const { addToast } = useAdminAuth();

  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [publishFilter, setPublishFilter] = useState("all");

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyServiceForm);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const loadServices = async () => {
    setLoading(true);
    try {
      const res = await apiRequest("/api/admin/services");
      setServices(res.services || []);
    } catch (err) {
      addToast(err.message || "Unable to load services.", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadServices();
  }, []);

  const filteredServices = useMemo(() => {
    const q = query.trim().toLowerCase();
    return services.filter((srv) => {
      if (publishFilter === "published" && !srv.is_published) return false;
      if (publishFilter === "draft" && srv.is_published) return false;
      if (!q) return true;
      const haystack = [
        srv.title,
        srv.category,
        srv.description,
        ...(srv.tags || []),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [services, query, publishFilter]);

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyServiceForm);
    setFormOpen(true);
  };

  const openEdit = (srv) => {
    setEditingId(srv.id);
    setForm({
      title: srv.title || "",
      category: srv.category || "GENERAL CARE",
      duration: srv.duration || "30–45 MIN",
      price: srv.price || "Price on consultation",
      image: srv.image || "/images/gallery/gallery-01.jpg",
      image_alt: srv.image_alt || srv.title || "",
      description: srv.description || "",
      tags: Array.isArray(srv.tags) ? srv.tags.join(", ") : "",
      is_published: Boolean(srv.is_published),
    });
    setFormOpen(true);
  };

  const handleImageUpload = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      addToast("Please upload a JPG, PNG, or WebP image.", "error");
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      addToast("Image must be smaller than 3 MB.", "error");
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      setUploading(true);
      try {
        const res = await apiRequest("/api/admin/upload", {
          method: "POST",
          body: {
            folder: "services",
            dataUrl: String(reader.result || ""),
          },
        });
        setForm((prev) => ({ ...prev, image: res.url }));
        addToast("Service image uploaded.", "success");
      } catch (err) {
        addToast(err.message || "Image upload failed.", "error");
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
        tags: form.tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
      };
      if (editingId) {
        const res = await apiRequest(`/api/admin/services/${editingId}`, {
          method: "PATCH",
          body: payload,
        });
        setServices((prev) =>
          prev.map((s) => (s.id === editingId ? res.service : s))
        );
        addToast("Service updated.", "success");
      } else {
        const res = await apiRequest("/api/admin/services", {
          method: "POST",
          body: payload,
        });
        setServices((prev) => [...prev, res.service]);
        addToast("Service added to catalog.", "success");
      }
      setFormOpen(false);
    } catch (err) {
      addToast(err.message || "Could not save service.", "error");
    } finally {
      setSaving(false);
    }
  };

  const togglePublished = async (srv) => {
    try {
      const res = await apiRequest(`/api/admin/services/${srv.id}`, {
        method: "PATCH",
        body: { is_published: !srv.is_published },
      });
      setServices((prev) =>
        prev.map((s) => (s.id === srv.id ? res.service : s))
      );
      addToast(
        res.service.is_published
          ? `${srv.title} published on Treatments page.`
          : `${srv.title} unpublished (hidden from public site).`,
        "info"
      );
    } catch (err) {
      addToast(err.message || "Unable to change visibility.", "error");
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await apiRequest(`/api/admin/services/${deleteTarget.id}`, {
        method: "DELETE",
      });
      setServices((prev) => prev.filter((s) => s.id !== deleteTarget.id));
      setDeleteTarget(null);
      addToast("Service deleted.", "info");
    } catch (err) {
      addToast(err.message || "Unable to delete service.", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="ndPageHeader">
        <div>
          <h1>Services &amp; Treatments</h1>
          <p>
            Update dental treatment descriptions, indicative starting
            estimates, images, and publishing visibility synced with the public
            Treatments page.
          </p>
        </div>
        <div className="ndHeaderActions">
          <button
            type="button"
            className="ndBtn ndBtn--secondary"
            onClick={loadServices}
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
            Add Service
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
                placeholder="Search service title, category, or tags..."
                aria-label="Search services"
              />
            </div>

            <select
              className="ndSelect"
              value={publishFilter}
              onChange={(e) => setPublishFilter(e.target.value)}
              aria-label="Filter services by publish state"
            >
              <option value="all">All Services ({services.length})</option>
              <option value="published">
                Published ({services.filter((s) => s.is_published).length})
              </option>
              <option value="draft">
                Unpublished ({services.filter((s) => !s.is_published).length})
              </option>
            </select>
          </div>
        </div>
      </section>

      {loading ? (
        <section className="ndPanel">
          <TableSkeleton rows={5} cols={4} />
        </section>
      ) : filteredServices.length === 0 ? (
        <section className="ndPanel">
          <EmptyState
            icon={Sparkles}
            title="No services found"
            description="Adjust your search or add a new dental treatment to your care catalog."
            action={
              <button
                type="button"
                className="ndBtn ndBtn--primary"
                onClick={openCreate}
              >
                <Plus size={15} />
                Add Service
              </button>
            }
          />
        </section>
      ) : (
        <div className="ndCardGrid">
          {filteredServices.map((srv, idx) => (
            <article className="ndEntityCard" key={srv.id}>
              <div className="ndEntityMedia">
                <img
                  src={assetUrl(srv.image || "/images/gallery/gallery-01.jpg")}
                  alt={srv.image_alt || srv.title}
                  loading="lazy"
                />
              </div>

              <div className="ndEntityBody">
                <div className="ndEntityMeta">
                  <span style={{ fontWeight: 600, color: "var(--nd-blue)" }}>
                    {srv.number || String(idx + 1).padStart(2, "0")} · {srv.category}
                  </span>
                  <StatusBadge
                    status={srv.is_published ? "Published" : "Draft"}
                  />
                </div>

                <h3>{srv.title}</h3>
                <p className="ndEntityDesc">{srv.description}</p>

                <div className="ndEntityDetails">
                  <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                    <Clock3 size={13} />
                    <span>{srv.duration}</span>
                  </div>
                  <div>
                    <strong>Estimate:</strong> {srv.price}
                  </div>
                  {srv.tags?.length > 0 && (
                    <div>
                      <strong>Highlights:</strong> {srv.tags.join(" · ")}
                    </div>
                  )}
                </div>

                <div className="ndEntityActions">
                  <button
                    type="button"
                    className="ndBtn ndBtn--secondary ndBtn--sm"
                    onClick={() => togglePublished(srv)}
                  >
                    {srv.is_published ? <EyeOff size={14} /> : <Eye size={14} />}
                    {srv.is_published ? "Unpublish" : "Publish"}
                  </button>

                  <div className="ndActionRow">
                    <button
                      type="button"
                      className="ndActionBtn"
                      title="Edit service"
                      aria-label={`Edit ${srv.title}`}
                      onClick={() => openEdit(srv)}
                    >
                      <Edit3 size={15} />
                    </button>
                    <button
                      type="button"
                      className="ndActionBtn ndActionBtn--danger"
                      title="Delete service"
                      aria-label={`Delete ${srv.title}`}
                      onClick={() => setDeleteTarget(srv)}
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

      {!loading && filteredServices.length > 0 && (
        <p className="ndCellSub" style={{ marginTop: "14px" }}>
          *Starting estimates reflect the indicative pricing shown on the public
          Treatments page; final fees are confirmed after dental examination.
        </p>
      )}

      <Modal
        open={formOpen}
        title={editingId ? "Edit Dental Service" : "Add New Dental Service"}
        kicker="CARE CATALOG"
        size="lg"
        onClose={() => setFormOpen(false)}
      >
        <form onSubmit={handleSave}>
          <div className="ndFormGrid">
            <div className="ndField ndField--full">
              <label>Service Image</label>
              <div className="ndUploadRow">
                <img
                  className="ndUploadThumb"
                  src={assetUrl(form.image || "/images/gallery/gallery-01.jpg")}
                  alt={form.image_alt || "Service preview"}
                />
                <div style={{ display: "grid", gap: "8px", flex: 1 }}>
                  <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center" }}>
                    <label
                      htmlFor="srv-img-upload"
                      className="ndBtn ndBtn--secondary ndBtn--sm"
                      style={{ cursor: "pointer" }}
                    >
                      <Upload size={14} />
                      {uploading ? "Uploading..." : "Upload Image"}
                    </label>
                    <input
                      id="srv-img-upload"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleImageUpload}
                      style={{ display: "none" }}
                    />
                    <select
                      className="ndSelect"
                      aria-label="Choose gallery image preset"
                      value={GALLERY_PRESETS.includes(form.image) ? form.image : ""}
                      onChange={(e) => {
                        if (e.target.value) {
                          setForm((f) => ({ ...f, image: e.target.value }));
                        }
                      }}
                    >
                      <option value="">Existing clinic gallery...</option>
                      {GALLERY_PRESETS.map((preset, i) => (
                        <option key={preset} value={preset}>
                          Gallery Image 0{i + 1}
                        </option>
                      ))}
                    </select>
                  </div>
                  <span className="ndCellSub">Current path: {form.image}</span>
                </div>
              </div>
            </div>

            <div className="ndField">
              <label htmlFor="srv-title">Service Title</label>
              <input
                id="srv-title"
                placeholder="Dental Check-Up"
                value={form.title}
                onChange={(e) =>
                  setForm((f) => ({ ...f, title: e.target.value }))
                }
                required
              />
            </div>

            <div className="ndField">
              <label htmlFor="srv-cat">Category</label>
              <input
                id="srv-cat"
                placeholder="PREVENTIVE CARE"
                value={form.category}
                onChange={(e) =>
                  setForm((f) => ({ ...f, category: e.target.value }))
                }
                required
              />
            </div>

            <div className="ndField">
              <label htmlFor="srv-duration">Duration</label>
              <input
                id="srv-duration"
                placeholder="30–45 MIN"
                value={form.duration}
                onChange={(e) =>
                  setForm((f) => ({ ...f, duration: e.target.value }))
                }
              />
            </div>

            <div className="ndField">
              <label htmlFor="srv-price">Starting Estimate</label>
              <input
                id="srv-price"
                placeholder="₹500 onwards"
                value={form.price}
                onChange={(e) =>
                  setForm((f) => ({ ...f, price: e.target.value }))
                }
              />
            </div>

            <div className="ndField">
              <label htmlFor="srv-alt">Image Alt Text</label>
              <input
                id="srv-alt"
                placeholder="Dental check-up and oral examination"
                value={form.image_alt}
                onChange={(e) =>
                  setForm((f) => ({ ...f, image_alt: e.target.value }))
                }
              />
            </div>

            <div className="ndField">
              <label htmlFor="srv-pub">Publishing Status</label>
              <select
                id="srv-pub"
                value={form.is_published ? "published" : "draft"}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    is_published: e.target.value === "published",
                  }))
                }
              >
                <option value="published">Published (Live on website)</option>
                <option value="draft">Unpublished (Hidden)</option>
              </select>
            </div>

            <div className="ndField ndField--full">
              <label htmlFor="srv-tags">Care Highlights (comma-separated)</label>
              <input
                id="srv-tags"
                placeholder="Oral examination, Gum health, Prevention"
                value={form.tags}
                onChange={(e) =>
                  setForm((f) => ({ ...f, tags: e.target.value }))
                }
              />
            </div>

            <div className="ndField ndField--full">
              <label htmlFor="srv-desc">Treatment Description</label>
              <textarea
                id="srv-desc"
                value={form.description}
                onChange={(e) =>
                  setForm((f) => ({ ...f, description: e.target.value }))
                }
                required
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
                  ? "Update Service"
                  : "Add Service"}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Dental Service"
        message={`Delete "${deleteTarget?.title}" from the treatment catalog? You can also unpublish a service instead if you only want to hide it temporarily.`}
        confirmLabel="Delete Service"
        danger
        loading={saving}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
