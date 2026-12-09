import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  BarChart3,
  Bell,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  HeartPulse,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Settings,
  Sparkles,
  Star,
  Stethoscope,
  Users,
  X,
} from "lucide-react";
import { apiRequest } from "../api/adminClient";
import { useAdminAuth } from "../context/AdminAuthContext";
import { ToastContainer } from "./AdminUI";

const navItems = [
  { label: "Dashboard", path: "/admin", end: true, icon: LayoutDashboard },
  { label: "Appointments", path: "/admin/appointments", icon: CalendarDays },
  { label: "Patients", path: "/admin/patients", icon: Users },
  { label: "Doctors", path: "/admin/doctors", icon: Stethoscope },
  {
    label: "Services & Treatments",
    path: "/admin/services",
    icon: Sparkles,
  },
  {
    label: "Contact Inquiries",
    path: "/admin/inquiries",
    icon: MessageSquare,
  },
  { label: "Reviews", path: "/admin/reviews", icon: Star },
  { label: "Notifications", path: "/admin/notifications", icon: Bell },
  {
    label: "Reports & Analytics",
    path: "/admin/reports",
    icon: BarChart3,
  },
  { label: "Settings", path: "/admin/settings", icon: Settings },
];

const routeTitles = {
  "/admin": { title: "Dashboard", section: "Overview" },
  "/admin/appointments": {
    title: "Appointments",
    section: "Schedule & Bookings",
  },
  "/admin/patients": { title: "Patients", section: "Patient Directory" },
  "/admin/doctors": { title: "Doctors", section: "Clinical Team" },
  "/admin/services": {
    title: "Services & Treatments",
    section: "Care Catalog",
  },
  "/admin/inquiries": {
    title: "Contact Inquiries",
    section: "Patient Enquiries",
  },
  "/admin/reviews": { title: "Reviews", section: "Patient Feedback" },
  "/admin/notifications": {
    title: "Notifications",
    section: "Alert Center",
  },
  "/admin/reports": {
    title: "Reports & Analytics",
    section: "Insights & Exports",
  },
  "/admin/settings": {
    title: "Settings",
    section: "Clinic & Account",
  },
};

export default function AdminLayout() {
  const { admin, logout, toasts, dismissToast, addToast } = useAdminAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [notifMenuOpen, setNotifMenuOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [recentNotifs, setRecentNotifs] = useState([]);

  const profileRef = useRef(null);
  const notifRef = useRef(null);

  const currentMeta = routeTitles[location.pathname] || {
    title: "Dashboard",
    section: "Clinic Operations",
  };

  useEffect(() => {
    document.title = `${currentMeta.title} | NOVADENT Admin`;
    let robots = document.querySelector('meta[name="robots"]');
    if (!robots) {
      robots = document.createElement("meta");
      robots.name = "robots";
      document.head.appendChild(robots);
    }
    robots.content = "noindex, nofollow";
  }, [currentMeta.title]);

  const loadNotificationSummary = async () => {
    try {
      const data = await apiRequest("/api/admin/notifications");
      const list = Array.isArray(data.notifications) ? data.notifications : [];
      setRecentNotifs(list.slice(0, 5));
      setUnreadCount(list.filter((n) => !n.is_read).length);
    } catch {
      // Non-blocking background refresh
    }
  };

  useEffect(() => {
    loadNotificationSummary();
    const timer = window.setInterval(loadNotificationSummary, 30000);
    return () => window.clearInterval(timer);
  }, [location.pathname]);

  useEffect(() => {
    const onDocClick = (event) => {
      if (profileRef.current && !profileRef.current.contains(event.target)) {
        setProfileMenuOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(event.target)) {
        setNotifMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const handleLogout = async () => {
    await logout();
    addToast("Signed out of NOVADENT Admin.", "info");
    navigate("/admin/login", { replace: true });
  };

  const initials = (admin?.name || admin?.email || "NA")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");

  return (
    <div className={`ndAdminRoot ${collapsed ? "is-collapsed" : ""}`}>
      {mobileOpen && (
        <button
          type="button"
          className="ndSidebarOverlay"
          aria-label="Close navigation menu"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside
        className={`ndSidebar ${mobileOpen ? "is-mobile-open" : ""}`}
        aria-label="Admin navigation"
      >
        <div className="ndSidebarBrand">
          <div className="ndBrandMark">
            <HeartPulse size={20} strokeWidth={2} />
          </div>
          {!collapsed && (
            <div className="ndBrandCopy">
              <strong>NOVADENT</strong>
              <span>Clinic Admin</span>
            </div>
          )}
          <button
            type="button"
            className="ndSidebarCollapseBtn"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>
          <button
            type="button"
            className="ndSidebarMobileClose"
            onClick={() => setMobileOpen(false)}
            aria-label="Close menu"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="ndSidebarNav">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.end}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `ndNavLink ${isActive ? "is-active" : ""}`
                }
                title={collapsed ? item.label : undefined}
              >
                <Icon size={18} strokeWidth={1.8} />
                {!collapsed && <span className="ndNavLabel">{item.label}</span>}
                {!collapsed &&
                  item.path === "/admin/notifications" &&
                  unreadCount > 0 && (
                    <span className="ndNavCount">{unreadCount}</span>
                  )}
              </NavLink>
            );
          })}
        </nav>

        <div className="ndSidebarFooter">
          <Link
            to="/"
            target="_blank"
            rel="noopener noreferrer"
            className="ndNavLink ndNavLink--subtle"
            title={collapsed ? "View Public Site" : undefined}
          >
            <ExternalLink size={17} strokeWidth={1.8} />
            {!collapsed && <span className="ndNavLabel">Public Website</span>}
          </Link>

          <button
            type="button"
            className="ndNavLink ndNavLink--logout"
            onClick={handleLogout}
            title={collapsed ? "Logout" : undefined}
          >
            <LogOut size={18} strokeWidth={1.8} />
            {!collapsed && <span className="ndNavLabel">Logout</span>}
          </button>
        </div>
      </aside>

      <div className="ndWorkspace">
        <header className="ndTopbar">
          <div className="ndTopbarLeft">
            <button
              type="button"
              className="ndIconBtn ndMobileMenuBtn"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu size={19} />
            </button>
            <div className="ndTopbarBrandTitle">
              <span className="ndTopbarCrumb">
                NOVADENT · {currentMeta.section}
              </span>
              <strong className="ndTopbarPageTitle">{currentMeta.title}</strong>
            </div>
          </div>

          <div className="ndTopbarRight">
            <div className="ndDropdownWrap" ref={notifRef}>
              <button
                type="button"
                className="ndIconBtn ndBellBtn"
                onClick={() => {
                  setNotifMenuOpen((v) => !v);
                  setProfileMenuOpen(false);
                }}
                aria-label="Notifications"
                aria-expanded={notifMenuOpen}
              >
                <Bell size={18} />
                {unreadCount > 0 && (
                  <span className="ndBellBadge">{unreadCount > 9 ? "9+" : unreadCount}</span>
                )}
              </button>

              {notifMenuOpen && (
                <div className="ndDropdownPanel ndDropdownPanel--notif">
                  <div className="ndDropdownHeader">
                    <strong>Notifications</strong>
                    <button
                      type="button"
                      className="ndTextAction"
                      onClick={() => {
                        setNotifMenuOpen(false);
                        navigate("/admin/notifications");
                      }}
                    >
                      View all
                    </button>
                  </div>
                  <div className="ndNotifPreviewList">
                    {recentNotifs.length === 0 ? (
                      <p className="ndNotifEmpty">No notifications yet.</p>
                    ) : (
                      recentNotifs.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          className={`ndNotifPreviewItem ${
                            !n.is_read ? "is-unread" : ""
                          }`}
                          onClick={() => {
                            setNotifMenuOpen(false);
                            navigate("/admin/notifications");
                          }}
                        >
                          <strong>{n.title}</strong>
                          <span>{n.message}</span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="ndDropdownWrap" ref={profileRef}>
              <button
                type="button"
                className="ndProfileTrigger"
                onClick={() => {
                  setProfileMenuOpen((v) => !v);
                  setNotifMenuOpen(false);
                }}
                aria-expanded={profileMenuOpen}
              >
                <span className="ndProfileAvatar">{initials}</span>
                <span className="ndProfileText">
                  <strong>{admin?.name || "Administrator"}</strong>
                  <span>{admin?.email || "Clinic Admin"}</span>
                </span>
                <ChevronDown size={15} />
              </button>

              {profileMenuOpen && (
                <div className="ndDropdownPanel ndDropdownPanel--profile">
                  <div className="ndProfileSummary">
                    <strong>{admin?.name}</strong>
                    <span>{admin?.email}</span>
                  </div>
                  <button
                    type="button"
                    className="ndDropdownItem"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      navigate("/admin/settings");
                    }}
                  >
                    <Settings size={15} />
                    Account &amp; Clinic Settings
                  </button>
                  <button
                    type="button"
                    className="ndDropdownItem ndDropdownItem--danger"
                    onClick={handleLogout}
                  >
                    <LogOut size={15} />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="ndMainContent novaAdminPage">
          <Outlet context={{ refreshNotifications: loadNotificationSummary }} />
        </main>
      </div>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
