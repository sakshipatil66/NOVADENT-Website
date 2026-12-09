import { useState } from "react";

export function TrendChart({ data = [], height = 220 }) {
  const [hoveredIdx, setHoveredIdx] = useState(null);
  const max = Math.max(4, ...data.map((d) => Number(d.count || 0)));

  if (!data.length) {
    return (
      <div className="ndChartEmpty">
        No appointment activity recorded in this period yet.
      </div>
    );
  }

  return (
    <div className="ndTrendChart" style={{ minHeight: `${height}px` }}>
      <div className="ndTrendBars">
        {data.map((item, idx) => {
          const val = Number(item.count || 0);
          const pct = Math.max(val > 0 ? 10 : 4, Math.round((val / max) * 100));
          const isHovered = hoveredIdx === idx;
          return (
            <div
              key={item.label + idx}
              className={`ndTrendCol ${isHovered ? "is-hovered" : ""}`}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              <div className="ndTrendValue">{val}</div>
              <div className="ndTrendTrack">
                <div
                  className={`ndTrendBar ${val === 0 ? "is-zero" : ""}`}
                  style={{ height: `${pct}%` }}
                  role="img"
                  aria-label={`${item.label}: ${val} appointments`}
                />
              </div>
              <div className="ndTrendLabel">{item.label}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const STATUS_COLORS = {
  Pending: "#D97706",
  Confirmed: "#1D6FA5",
  Completed: "#16A34A",
  Cancelled: "#DC2626",
};

export function StatusDistributionChart({ items = [] }) {
  const total = items.reduce((sum, i) => sum + Number(i.count || 0), 0);
  const size = 156;
  const stroke = 20;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;

  let offsetAcc = 0;

  return (
    <div className="ndDonutWrap">
      <div className="ndDonutVisual">
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          role="img"
          aria-label="Appointment status distribution"
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="#EEF2F6"
            strokeWidth={stroke}
          />
          {total > 0 &&
            items.map((item) => {
              const count = Number(item.count || 0);
              if (count === 0) return null;
              const segLen = (count / total) * circumference;
              const dashArray = `${segLen} ${circumference - segLen}`;
              const dashOffset = -offsetAcc;
              offsetAcc += segLen;
              return (
                <circle
                  key={item.status}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  fill="none"
                  stroke={STATUS_COLORS[item.status] || "#64748B"}
                  strokeWidth={stroke}
                  strokeDasharray={dashArray}
                  strokeDashoffset={dashOffset}
                  transform={`rotate(-90 ${size / 2} ${size / 2})`}
                />
              );
            })}
        </svg>
        <div className="ndDonutCenter">
          <strong>{total}</strong>
          <span>Total</span>
        </div>
      </div>

      <div className="ndDonutLegend">
        {items.map((item) => {
          const count = Number(item.count || 0);
          const pct = total > 0 ? Math.round((count / total) * 100) : 0;
          return (
            <div className="ndLegendRow" key={item.status}>
              <span
                className="ndLegendSwatch"
                style={{
                  backgroundColor: STATUS_COLORS[item.status] || "#64748B",
                }}
              />
              <span className="ndLegendName">{item.status}</span>
              <strong className="ndLegendCount">{count}</strong>
              <span className="ndLegendPct">{pct}%</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function HorizontalBarList({ items = [], labelKey = "label", valueKey = "total" }) {
  const max = Math.max(1, ...items.map((i) => Number(i[valueKey] || 0)));

  if (!items.length) {
    return (
      <div className="ndChartEmpty">No breakdown data available yet.</div>
    );
  }

  return (
    <div className="ndHBarList">
      {items.map((item, idx) => {
        const val = Number(item[valueKey] || 0);
        const pct = Math.round((val / max) * 100);
        return (
          <div className="ndHBarRow" key={String(item[labelKey]) + idx}>
            <div className="ndHBarTop">
              <span>{item[labelKey]}</span>
              <strong>{val}</strong>
            </div>
            <div className="ndHBarTrack">
              <div className="ndHBarFill" style={{ width: `${pct}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
