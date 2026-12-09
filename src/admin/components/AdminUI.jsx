import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Info,
  X,
  XCircle,
} from "lucide-react";

export function ToastContainer({ toasts, onDismiss }) {
  if (!toasts.length) return null;
  return (
    <div className="ndToastStack" aria-live="polite" aria-label="Notifications">
      {toasts.map((toast) => {
        const Icon =
          toast.type === "error"
            ? XCircle
            : toast.type === "warning"
              ? AlertTriangle
              : toast.type === "info"
                ? Info
                : CheckCircle2;
        return (
          <div key={toast.id} className={`ndToast ndToast--${toast.type}`}>
            <Icon size={17} aria-hidden="true" />
            <span>{toast.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
            >
              <X size={15} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Confirm",
  danger = false,
  loading = false,
  onConfirm,
  onCancel,
}) {
  if (!open) return null;
  return (
    <div
      className="ndModalBackdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !loading) onCancel();
      }}
    >
      <div
        className="ndModal ndModal--sm"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="nd-confirm-title"
      >
        <div className="ndModalHeader">
          <div>
            <span className="ndModalKicker">CONFIRM ACTION</span>
            <h2 id="nd-confirm-title">{title}</h2>
          </div>
          <button
            type="button"
            className="ndIconBtn"
            onClick={onCancel}
            disabled={loading}
            aria-label="Close dialog"
          >
            <X size={18} />
          </button>
        </div>
        <div className="ndModalBody">
          <p className="ndConfirmText">{message}</p>
        </div>
        <div className="ndModalFooter">
          <button
            type="button"
            className="ndBtn ndBtn--secondary"
            onClick={onCancel}
            disabled={loading}
          >
            Cancel
          </button>
          <button
            type="button"
            className={`ndBtn ${danger ? "ndBtn--danger" : "ndBtn--primary"}`}
            onClick={onConfirm}
            disabled={loading}
          >
            {loading ? "Processing..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function Modal({ open, title, kicker, size = "md", onClose, children }) {
  if (!open) return null;
  return (
    <div
      className="ndModalBackdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`ndModal ndModal--${size}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="nd-modal-title"
      >
        <div className="ndModalHeader">
          <div>
            {kicker && <span className="ndModalKicker">{kicker}</span>}
            <h2 id="nd-modal-title">{title}</h2>
          </div>
          <button
            type="button"
            className="ndIconBtn"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={18} />
          </button>
        </div>
        <div className="ndModalBody">{children}</div>
      </div>
    </div>
  );
}

export function TableSkeleton({ rows = 5, cols = 5 }) {
  return (
    <div className="ndSkeletonWrap" aria-busy="true" aria-label="Loading data">
      {Array.from({ length: rows }).map((_, r) => (
        <div className="ndSkeletonRow" key={r}>
          {Array.from({ length: cols }).map((__, c) => (
            <div className="ndSkeletonCell" key={c} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function CardsSkeleton({ count = 4 }) {
  return (
    <div className="ndKpiGrid" aria-busy="true" aria-label="Loading metrics">
      {Array.from({ length: count }).map((_, idx) => (
        <div className="ndKpiCard ndSkeletonCard" key={idx}>
          <div className="ndSkeletonLine ndSkeletonLine--sm" />
          <div className="ndSkeletonLine ndSkeletonLine--lg" />
          <div className="ndSkeletonLine ndSkeletonLine--xs" />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="ndEmptyState">
      {Icon && (
        <div className="ndEmptyIcon">
          <Icon size={26} strokeWidth={1.6} />
        </div>
      )}
      <h3>{title}</h3>
      <p>{description}</p>
      {action && <div className="ndEmptyAction">{action}</div>}
    </div>
  );
}

export function Pagination({
  page,
  totalPages,
  totalItems,
  pageSize,
  onPageChange,
}) {
  if (totalItems === 0) return null;
  const start = (page - 1) * pageSize + 1;
  const end = Math.min(totalItems, page * pageSize);

  return (
    <div className="ndPagination">
      <span className="ndPaginationMeta">
        Showing {start}–{end} of {totalItems}
      </span>
      <div className="ndPaginationControls">
        <button
          type="button"
          className="ndBtn ndBtn--secondary ndBtn--sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          aria-label="Previous page"
        >
          <ChevronLeft size={15} />
          Prev
        </button>
        <span className="ndPaginationPage">
          Page {page} of {Math.max(1, totalPages)}
        </span>
        <button
          type="button"
          className="ndBtn ndBtn--secondary ndBtn--sm"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          aria-label="Next page"
        >
          Next
          <ChevronRight size={15} />
        </button>
      </div>
    </div>
  );
}

export function StatusBadge({ status }) {
  const key = String(status || "Pending")
    .toLowerCase()
    .replace(/\s+/g, "-");
  return <span className={`ndStatusBadge ndStatusBadge--${key}`}>{status}</span>;
}
