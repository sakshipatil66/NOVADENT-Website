import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  BarChart3,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  Clock3,
  MessageSquare,
  RefreshCw,
  Star,
  Stethoscope,
  UserPlus,
  Users,
  XCircle,
} from "lucide-react";
import { apiRequest } from "../api/adminClient";
import { useAdminAuth } from "../context/AdminAuthContext";
import {
  StatusDistributionChart,
  TrendChart,
} from "../components/AdminCharts";
import {
  CardsSkeleton,
  EmptyState,
  StatusBadge,
  TableSkeleton,
} from "../components/AdminUI";

export default function OverviewPage() {
  const navigate = useNavigate();
  const { addToast } = useAdminAuth();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [trendMode, setTrendMode] = useState("weekly");

  const loadOverview = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await apiRequest("/api/admin/overview");
      setData(res);
    } catch (err) {
      setError(err.message || "Unable to load clinic overview.");
      addToast(err.message || "Failed to load overview.", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const stats = data?.stats || {};
  const kpiCards = [
    {
      label: "Total Appointments",
      value: stats.totalAppointments ?? 0,
      sub: "All recorded bookings",
      icon: CalendarDays,
      tone: "",
    },
    {
      label: "Today's Appointments",
      value: stats.todaysAppointments ?? 0,
      sub: "Scheduled for today",
      icon: CalendarClock,
      tone: "",
    },
    {
      label: "Pending Appointments",
      value: stats.pendingAppointments ?? 0,
      sub: "Awaiting confirmation",
      icon: Clock3,
      tone: "amber",
    },
    {
      label: "Confirmed Appointments",
      value: stats.confirmedAppointments ?? 0,
      sub: "Ready for visit",
      icon: CalendarCheck,
      tone: "",
    },
    {
      label: "Completed Appointments",
      value: stats.completedAppointments ?? 0,
      sub: "Finished consultations",
      icon: CheckCircle2,
      tone: "green",
    },
    {
      label: "Cancelled Appointments",
      value: stats.cancelledAppointments ?? 0,
      sub: "Cancelled slots",
      icon: XCircle,
      tone: "red",
    },
    {
      label: "Total Patients",
      value: stats.totalPatients ?? 0,
      sub: "Registered directory",
      icon: Users,
      tone: "",
    },
    {
      label: "Total Doctors",
      value: stats.totalDoctors ?? 0,
      sub: "Clinical specialists",
      icon: Stethoscope,
      tone: "",
    },
    {
      label: "Contact Inquiries",
      value: stats.totalInquiries ?? 0,
      sub: "Patient messages",
      icon: MessageSquare,
      tone: "amber",
    },
    {
      label: "Total Reviews",
      value: stats.totalReviews ?? 0,
      sub: "Patient feedback",
      icon: Star,
      tone: "green",
    },
  ];

  return (
    <div>
      <div className="ndPageHeader">
        <div>
          <h1>Clinic Operations Overview</h1>
          <p>
            Live database metrics across appointments, patients, team schedules,
            and patient feedback.
          </p>
        </div>
        <div className="ndHeaderActions">
          <button
            type="button"
            className="ndBtn ndBtn--secondary"
            onClick={loadOverview}
            disabled={loading}
          >
            <RefreshCw size={15} />
            Refresh
          </button>
          <button
            type="button"
            className="ndBtn ndBtn--primary"
            onClick={() => navigate("/admin/appointments?new=1")}
          >
            <CalendarPlus size={15} />
            New Appointment
          </button>
        </div>
      </div>

      {error && (
        <div className="ndAlert ndAlert--error" role="alert">
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <CardsSkeleton count={10} />
      ) : (
        <section className="ndKpiGrid" aria-label="Clinic summary metrics">
          {kpiCards.map((card) => {
            const Icon = card.icon;
            return (
              <article className="ndKpiCard" key={card.label}>
                <div className="ndKpiTop">
                  <span>{card.label}</span>
                  <div
                    className={`ndKpiIcon ${
                      card.tone ? `ndKpiIcon--${card.tone}` : ""
                    }`}
                  >
                    <Icon size={17} />
                  </div>
                </div>
                <strong className="ndKpiValue ndTabular">{card.value}</strong>
                <p className="ndKpiSub">{card.sub}</p>
              </article>
            );
          })}
        </section>
      )}

      <section className="ndQuickActions" aria-label="Quick actions">
        <button
          type="button"
          className="ndQuickActionBtn"
          onClick={() => navigate("/admin/appointments?new=1")}
        >
          <CalendarPlus size={18} />
          <div>
            <strong>Schedule Appointment</strong>
            <span>Create booking manually</span>
          </div>
        </button>

        <button
          type="button"
          className="ndQuickActionBtn"
          onClick={() => navigate("/admin/patients?new=1")}
        >
          <UserPlus size={18} />
          <div>
            <strong>Add Patient Record</strong>
            <span>Register new patient</span>
          </div>
        </button>

        <button
          type="button"
          className="ndQuickActionBtn"
          onClick={() => navigate("/admin/doctors")}
        >
          <Stethoscope size={18} />
          <div>
            <strong>Manage Doctors</strong>
            <span>Schedules &amp; profiles</span>
          </div>
        </button>

        <button
          type="button"
          className="ndQuickActionBtn"
          onClick={() => navigate("/admin/reports")}
        >
          <BarChart3 size={18} />
          <div>
            <strong>Export Reports</strong>
            <span>Analytics &amp; CSV</span>
          </div>
        </button>
      </section>

      <section className="ndTwoCol">
        <div className="ndPanel">
          <div className="ndPanelHeader">
            <div>
              <h2>Appointment Trends</h2>
              <p>
                {trendMode === "weekly"
                  ? "Daily volume over the last 7 days"
                  : "Monthly volume over the last 6 months"}
              </p>
            </div>
            <div className="ndSegmented" role="group" aria-label="Trend period">
              <button
                type="button"
                className={trendMode === "weekly" ? "is-active" : ""}
                onClick={() => setTrendMode("weekly")}
              >
                Weekly
              </button>
              <button
                type="button"
                className={trendMode === "monthly" ? "is-active" : ""}
                onClick={() => setTrendMode("monthly")}
              >
                Monthly
              </button>
            </div>
          </div>
          <div className="ndPanelBody">
            <TrendChart
              data={
                trendMode === "weekly"
                  ? data?.weeklyTrend || []
                  : data?.monthlyTrend || []
              }
            />
          </div>
        </div>

        <div className="ndPanel">
          <div className="ndPanelHeader">
            <div>
              <h2>Status Distribution</h2>
              <p>Breakdown of all recorded appointments</p>
            </div>
          </div>
          <div className="ndPanelBody">
            <StatusDistributionChart items={data?.statusDistribution || []} />
          </div>
        </div>
      </section>

      <section className="ndTwoColEqual">
        <div className="ndPanel">
          <div className="ndPanelHeader">
            <div>
              <h2>Upcoming Appointments</h2>
              <p>Pending and confirmed visits from today onward</p>
            </div>
            <button
              type="button"
              className="ndBtn ndBtn--secondary ndBtn--sm"
              onClick={() => navigate("/admin/appointments")}
            >
              View All
            </button>
          </div>
          {loading ? (
            <TableSkeleton rows={4} cols={4} />
          ) : (data?.upcomingAppointments || []).length === 0 ? (
            <EmptyState
              icon={CalendarDays}
              title="No upcoming appointments"
              description="New bookings from the public website or manual entries will appear here."
            />
          ) : (
            <div className="ndTableWrap">
              <table className="ndTable" style={{ minWidth: "520px" }}>
                <thead>
                  <tr>
                    <th>Patient</th>
                    <th>Treatment</th>
                    <th>Schedule</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.upcomingAppointments.map((a) => (
                    <tr key={a.id}>
                      <td>
                        <span className="ndCellPrimary">{a.patient_name}</span>
                        <span className="ndCellSub ndTabular">
                          {a.appointment_id}
                        </span>
                      </td>
                      <td>
                        <span className="ndCellPrimary">{a.service}</span>
                        <span className="ndCellSub">{a.doctor}</span>
                      </td>
                      <td className="ndTabular">
                        <span className="ndCellPrimary">
                          {a.appointment_date}
                        </span>
                        <span className="ndCellSub">{a.appointment_time}</span>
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

        <div className="ndPanel">
          <div className="ndPanelHeader">
            <div>
              <h2>Recent Patient Inquiries</h2>
              <p>Latest messages submitted via the Contact page</p>
            </div>
            <button
              type="button"
              className="ndBtn ndBtn--secondary ndBtn--sm"
              onClick={() => navigate("/admin/inquiries")}
            >
              Manage
            </button>
          </div>
          {loading ? (
            <TableSkeleton rows={4} cols={3} />
          ) : (data?.recentInquiries || []).length === 0 ? (
            <EmptyState
              icon={MessageSquare}
              title="No contact inquiries yet"
              description="Enquiries sent through the Contact Us form will appear here."
            />
          ) : (
            <div className="ndTableWrap">
              <table className="ndTable" style={{ minWidth: "480px" }}>
                <thead>
                  <tr>
                    <th>Sender</th>
                    <th>Subject</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recentInquiries.map((inq) => (
                    <tr key={inq.id}>
                      <td>
                        <span className="ndCellPrimary">{inq.name}</span>
                        <span className="ndCellSub ndTabular">{inq.phone}</span>
                      </td>
                      <td>
                        <span className="ndCellPrimary">{inq.subject}</span>
                        <span className="ndCellSub ndTabular">
                          {String(inq.created_at || "").slice(0, 10)}
                        </span>
                      </td>
                      <td>
                        <StatusBadge status={inq.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      <section className="ndPanel">
        <div className="ndPanelHeader">
          <div>
            <h2>Recent Appointment Activity</h2>
            <p>Latest appointment requests and manual clinic bookings</p>
          </div>
          <button
            type="button"
            className="ndBtn ndBtn--secondary ndBtn--sm"
            onClick={() => navigate("/admin/appointments")}
          >
            Open Appointments
          </button>
        </div>
        {loading ? (
          <TableSkeleton rows={4} cols={5} />
        ) : (data?.recentAppointments || []).length === 0 ? (
          <EmptyState
            icon={CalendarClock}
            title="No appointment activity yet"
            description="Once patients request visits or you schedule an appointment, activity will appear here."
            action={
              <button
                type="button"
                className="ndBtn ndBtn--primary"
                onClick={() => navigate("/admin/appointments?new=1")}
              >
                <CalendarPlus size={15} />
                Add Manual Appointment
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
                  <th>Requested Slot</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {data.recentAppointments.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <span className="ndCellPrimary">{a.patient_name}</span>
                      <span className="ndCellSub ndTabular">
                        {a.appointment_id}
                      </span>
                    </td>
                    <td>
                      <span className="ndCellPrimary ndTabular">{a.phone}</span>
                      <span className="ndCellSub">{a.email}</span>
                    </td>
                    <td>
                      <span className="ndCellPrimary">{a.service}</span>
                      <span className="ndCellSub">{a.doctor}</span>
                    </td>
                    <td className="ndTabular">
                      <span className="ndCellPrimary">
                        {a.appointment_date}
                      </span>
                      <span className="ndCellSub">{a.appointment_time}</span>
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
      </section>
    </div>
  );
}
