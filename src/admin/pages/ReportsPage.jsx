import { useEffect, useState } from "react";
import { BarChart3, Download, RefreshCw } from "lucide-react";
import { apiRequest, downloadCsv } from "../api/adminClient";
import { useAdminAuth } from "../context/AdminAuthContext";
import {
  HorizontalBarList,
  StatusDistributionChart,
  TrendChart,
} from "../components/AdminCharts";
import { EmptyState, TableSkeleton } from "../components/AdminUI";

const REPORT_TABS = [
  { id: "daily", label: "Daily" },
  { id: "weekly", label: "Weekly" },
  { id: "monthly", label: "Monthly" },
  { id: "status", label: "By Status" },
  { id: "doctor", label: "Doctor-wise" },
  { id: "service", label: "Service-wise" },
  { id: "patients", label: "Patient Registrations" },
];

export default function ReportsPage() {
  const { addToast } = useAdminAuth();

  const [tab, setTab] = useState("daily");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  const loadReports = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      const res = await apiRequest(`/api/admin/reports?${params.toString()}`);
      setData(res);
    } catch (err) {
      addToast(err.message || "Unable to load analytics reports.", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReports();
  }, [from, to]);

  const handleExport = async (exportType) => {
    setExporting(true);
    try {
      const params = new URLSearchParams({ type: exportType });
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      await downloadCsv(
        `/api/admin/reports/export?${params.toString()}`,
        `novadent-report-${exportType}.csv`
      );
      addToast(`Exported ${exportType} report CSV.`, "success");
    } catch (err) {
      addToast(err.message || "CSV export failed.", "error");
    } finally {
      setExporting(false);
    }
  };

  const exportTypeForTab =
    tab === "doctor" || tab === "service" || tab === "patients"
      ? tab
      : "daily";

  return (
    <div>
      <div className="ndPageHeader">
        <div>
          <h1>Reports &amp; Analytics</h1>
          <p>
            Analyze appointment volume, status breakdowns, doctor workloads,
            popular treatments, and patient registrations.
          </p>
        </div>
        <div className="ndHeaderActions">
          <button
            type="button"
            className="ndBtn ndBtn--secondary"
            onClick={loadReports}
            disabled={loading}
          >
            <RefreshCw size={15} />
            Refresh
          </button>
          <button
            type="button"
            className="ndBtn ndBtn--primary"
            disabled={exporting}
            onClick={() => handleExport(exportTypeForTab)}
          >
            <Download size={15} />
            {exporting ? "Exporting..." : "Export CSV"}
          </button>
        </div>
      </div>

      <section className="ndPanel" style={{ marginBottom: "18px" }}>
        <div className="ndToolbar">
          <div className="ndFilterGroup">
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <label htmlFor="rep-from" className="ndCellSub">
                From
              </label>
              <input
                id="rep-from"
                type="date"
                className="ndInput"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <label htmlFor="rep-to" className="ndCellSub">
                To
              </label>
              <input
                id="rep-to"
                type="date"
                className="ndInput"
                value={to}
                onChange={(e) => setTo(e.target.value)}
              />
            </div>

            {(from || to) && (
              <button
                type="button"
                className="ndBtn ndBtn--secondary ndBtn--sm"
                onClick={() => {
                  setFrom("");
                  setTo("");
                }}
              >
                Clear Dates
              </button>
            )}
          </div>

          <div className="ndSegmented" role="tablist" aria-label="Report sections">
            {REPORT_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                className={tab === t.id ? "is-active" : ""}
                onClick={() => setTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {loading ? (
        <section className="ndPanel">
          <TableSkeleton rows={5} cols={5} />
        </section>
      ) : !data ? (
        <section className="ndPanel">
          <EmptyState
            icon={BarChart3}
            title="Report data unavailable"
            description="Refresh to load clinic analytics."
          />
        </section>
      ) : (
        <div style={{ display: "grid", gap: "18px" }}>
          {(tab === "daily" || tab === "weekly" || tab === "monthly") && (
            <>
              <section className="ndPanel">
                <div className="ndPanelHeader">
                  <div>
                    <h2>
                      {tab === "daily"
                        ? "Daily Appointment Trend"
                        : tab === "weekly"
                          ? "Weekly Appointment Trend"
                          : "Monthly Appointment Trend"}
                    </h2>
                    <p>Appointments grouped by {tab} period</p>
                  </div>
                </div>
                <div className="ndPanelBody">
                  <TrendChart
                    data={[...(data[tab] || [])]
                      .reverse()
                      .map((row) => ({
                        label: row.period,
                        count: Number(row.total || 0),
                      }))}
                  />
                </div>
              </section>

              <section className="ndPanel">
                <div className="ndPanelHeader">
                  <h2>Period Breakdown</h2>
                </div>
                {(data[tab] || []).length === 0 ? (
                  <EmptyState
                    icon={BarChart3}
                    title="No records in selected date range"
                    description="Adjust the date filters or record clinic appointments to generate period metrics."
                  />
                ) : (
                  <div className="ndTableWrap">
                    <table className="ndTable">
                      <thead>
                        <tr>
                          <th>Period</th>
                          <th>Total</th>
                          <th>Confirmed</th>
                          <th>Completed</th>
                          <th>Cancelled</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data[tab].map((r) => (
                          <tr key={r.period}>
                            <td className="ndTabular">
                              <strong>{r.period}</strong>
                            </td>
                            <td className="ndTabular">{r.total}</td>
                            <td className="ndTabular">{r.confirmed || 0}</td>
                            <td className="ndTabular">{r.completed || 0}</td>
                            <td className="ndTabular">{r.cancelled || 0}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}

          {tab === "status" && (
            <section className="ndPanel">
              <div className="ndPanelHeader">
                <div>
                  <h2>Appointment Status Report</h2>
                  <p>Distribution across Pending, Confirmed, Completed, and Cancelled</p>
                </div>
              </div>
              <div className="ndPanelBody">
                <StatusDistributionChart items={data.byStatus || []} />
              </div>
            </section>
          )}

          {tab === "doctor" && (
            <div className="ndTwoColEqual">
              <section className="ndPanel">
                <div className="ndPanelHeader">
                  <h2>Doctor Workload Comparison</h2>
                </div>
                <div className="ndPanelBody">
                  <HorizontalBarList
                    items={data.byDoctor || []}
                    labelKey="doctor"
                    valueKey="total"
                  />
                </div>
              </section>

              <section className="ndPanel">
                <div className="ndPanelHeader">
                  <h2>Doctor-wise Table</h2>
                </div>
                {(data.byDoctor || []).length === 0 ? (
                  <EmptyState
                    icon={BarChart3}
                    title="No doctor statistics yet"
                    description="Statistics populate as patients book appointments with doctors."
                  />
                ) : (
                  <div className="ndTableWrap">
                    <table className="ndTable" style={{ minWidth: "400px" }}>
                      <thead>
                        <tr>
                          <th>Doctor</th>
                          <th>Total</th>
                          <th>Confirmed</th>
                          <th>Completed</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.byDoctor.map((d) => (
                          <tr key={d.doctor}>
                            <td>
                              <strong>{d.doctor}</strong>
                            </td>
                            <td className="ndTabular">{d.total}</td>
                            <td className="ndTabular">{d.confirmed || 0}</td>
                            <td className="ndTabular">{d.completed || 0}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          )}

          {tab === "service" && (
            <div className="ndTwoColEqual">
              <section className="ndPanel">
                <div className="ndPanelHeader">
                  <h2>Service Demand</h2>
                </div>
                <div className="ndPanelBody">
                  <HorizontalBarList
                    items={data.byService || []}
                    labelKey="service"
                    valueKey="total"
                  />
                </div>
              </section>

              <section className="ndPanel">
                <div className="ndPanelHeader">
                  <h2>Service-wise Breakdown</h2>
                </div>
                {(data.byService || []).length === 0 ? (
                  <EmptyState
                    icon={BarChart3}
                    title="No service statistics yet"
                    description="Treatment analytics appear once appointments are recorded."
                  />
                ) : (
                  <div className="ndTableWrap">
                    <table className="ndTable" style={{ minWidth: "400px" }}>
                      <thead>
                        <tr>
                          <th>Dental Service</th>
                          <th>Total Bookings</th>
                          <th>Completed</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.byService.map((s) => (
                          <tr key={s.service}>
                            <td>
                              <strong>{s.service}</strong>
                            </td>
                            <td className="ndTabular">{s.total}</td>
                            <td className="ndTabular">{s.completed || 0}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          )}

          {tab === "patients" && (
            <section className="ndPanel">
              <div className="ndPanelHeader">
                <div>
                  <h2>Patient Registration Report</h2>
                  <p>New patient profiles added by registration date</p>
                </div>
                <button
                  type="button"
                  className="ndBtn ndBtn--secondary ndBtn--sm"
                  onClick={() => handleExport("patients")}
                >
                  <Download size={14} />
                  Export Patient Directory CSV
                </button>
              </div>
              {(data.patientRegistrations || []).length === 0 ? (
                <EmptyState
                  icon={BarChart3}
                  title="No patient registrations yet"
                  description="Registrations appear as patients submit bookings or are added manually."
                />
              ) : (
                <div className="ndPanelBody">
                  <TrendChart
                    data={[...data.patientRegistrations]
                      .reverse()
                      .map((r) => ({
                        label: r.date,
                        count: Number(r.count || 0),
                      }))}
                  />
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
