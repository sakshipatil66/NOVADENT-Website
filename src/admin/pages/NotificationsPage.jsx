import { useEffect, useMemo, useState } from "react";
import { useNavigate, useOutletContext } from "react-router-dom";
import {
  Bell,
  CalendarClock,
  Check,
  CheckCheck,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { apiRequest } from "../api/adminClient";
import { useAdminAuth } from "../context/AdminAuthContext";
import { EmptyState, StatusBadge, TableSkeleton } from "../components/AdminUI";

export default function NotificationsPage() {
  const { addToast } = useAdminAuth();
  const navigate = useNavigate();
  const outletContext = useOutletContext();
  const refreshNotifications = outletContext?.refreshNotifications;

  const [notifications, setNotifications] = useState([]);
  const [reminders, setReminders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState("all");
  const [onlyUnread, setOnlyUnread] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await apiRequest("/api/admin/notifications");
      setNotifications(res.notifications || []);
      setReminders(res.upcomingReminders || []);
    } catch (err) {
      addToast(err.message || "Unable to load notifications.", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filtered = useMemo(() => {
    return notifications.filter((n) => {
      if (onlyUnread && n.is_read) return false;
      if (typeFilter !== "all" && n.type !== typeFilter) return false;
      return true;
    });
  }, [notifications, typeFilter, onlyUnread]);

  const markRead = async (item) => {
    if (item.is_read) return;
    try {
      await apiRequest(`/api/admin/notifications/${item.id}/read`, {
        method: "PATCH",
      });
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n))
      );
      if (refreshNotifications) refreshNotifications();
    } catch (err) {
      addToast(err.message || "Unable to update notification.", "error");
    }
  };

  const markAllRead = async () => {
    try {
      await apiRequest("/api/admin/notifications/read-all", {
        method: "POST",
      });
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      if (refreshNotifications) refreshNotifications();
      addToast("All notifications marked as read.", "success");
    } catch (err) {
      addToast(err.message || "Unable to mark all read.", "error");
    }
  };

  const removeNotification = async (item) => {
    try {
      await apiRequest(`/api/admin/notifications/${item.id}`, {
        method: "DELETE",
      });
      setNotifications((prev) => prev.filter((n) => n.id !== item.id));
      if (refreshNotifications) refreshNotifications();
    } catch (err) {
      addToast(err.message || "Unable to remove notification.", "error");
    }
  };

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return (
    <div>
      <div className="ndPageHeader">
        <div>
          <h1>Notifications Center</h1>
          <p>
            Track new booking requests, status changes, patient inquiries,
            review submissions, and upcoming appointment reminders.
          </p>
        </div>
        <div className="ndHeaderActions">
          <button
            type="button"
            className="ndBtn ndBtn--secondary"
            onClick={loadData}
            disabled={loading}
          >
            <RefreshCw size={15} />
            Refresh
          </button>
          <button
            type="button"
            className="ndBtn ndBtn--primary"
            disabled={unreadCount === 0}
            onClick={markAllRead}
          >
            <CheckCheck size={15} />
            Mark All Read
          </button>
        </div>
      </div>

      {/* Upcoming Appointment Reminders */}
      <section className="ndPanel" style={{ marginBottom: "18px" }}>
        <div className="ndPanelHeader">
          <div>
            <h2>Upcoming Appointment Reminders</h2>
            <p>
              Pending or confirmed appointments scheduled within your reminder
              lead window.
            </p>
          </div>
          <button
            type="button"
            className="ndBtn ndBtn--secondary ndBtn--sm"
            onClick={() => navigate("/admin/appointments")}
          >
            Open Schedule
          </button>
        </div>

        {reminders.length === 0 ? (
          <div className="ndPanelBody">
            <span className="ndCellSub">
              No upcoming appointments within the configured reminder window.
            </span>
          </div>
        ) : (
          <div className="ndTableWrap">
            <table className="ndTable">
              <thead>
                <tr>
                  <th>Patient</th>
                  <th>Treatment</th>
                  <th>Doctor</th>
                  <th>Schedule</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {reminders.map((rem) => (
                  <tr key={rem.id}>
                    <td>
                      <span className="ndCellPrimary">{rem.patient_name}</span>
                      <span className="ndCellSub ndTabular">
                        {rem.appointment_id}
                      </span>
                    </td>
                    <td>{rem.service}</td>
                    <td>{rem.doctor}</td>
                    <td className="ndTabular">
                      <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                        <CalendarClock size={14} />
                        {rem.appointment_date} · {rem.appointment_time}
                      </span>
                    </td>
                    <td>
                      <StatusBadge status={rem.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Activity Notification Feed */}
      <section className="ndPanel">
        <div className="ndToolbar">
          <div className="ndFilterGroup">
            <select
              className="ndSelect"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              aria-label="Filter notifications by type"
            >
              <option value="all">All Event Types</option>
              <option value="appointment">New Appointments</option>
              <option value="status_update">Status Updates</option>
              <option value="inquiry">Contact Inquiries</option>
              <option value="review">Review Submissions</option>
            </select>

            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                fontSize: "13px",
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                checked={onlyUnread}
                onChange={(e) => setOnlyUnread(e.target.checked)}
              />
              Unread only ({unreadCount})
            </label>
          </div>
        </div>

        {loading ? (
          <TableSkeleton rows={4} cols={3} />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Bell}
            title="No notifications to display"
            description="Alerts appear automatically when patients submit bookings, inquiries, or reviews."
          />
        ) : (
          <div className="ndNotifFeed">
            {filtered.map((item) => (
              <div
                key={item.id}
                className={`ndNotifRow ${!item.is_read ? "is-unread" : ""}`}
              >
                <div>
                  <span className="ndCellPrimary">{item.title}</span>
                  <span className="ndCellSub" style={{ color: "var(--nd-text-secondary)" }}>
                    {item.message}
                  </span>
                  <span className="ndCellSub ndTabular" style={{ marginTop: "4px" }}>
                    {item.created_at}
                  </span>
                </div>

                <div className="ndActionRow">
                  {!item.is_read && (
                    <button
                      type="button"
                      className="ndActionBtn"
                      title="Mark as read"
                      aria-label="Mark notification as read"
                      onClick={() => markRead(item)}
                    >
                      <Check size={15} />
                    </button>
                  )}
                  <button
                    type="button"
                    className="ndActionBtn ndActionBtn--danger"
                    title="Dismiss notification"
                    aria-label="Dismiss notification"
                    onClick={() => removeNotification(item)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
