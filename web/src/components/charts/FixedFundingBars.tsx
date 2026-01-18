import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Cell } from "recharts";
import { fmtMoney } from "../../utils/money";
import { useInView } from "../../hooks/useInView";

export type FixedItem = {
  name: string;
  funded: number;
  remaining: number;
  fundedCents: number;
  remainingCents: number;
  aheadCents?: number;
  isOverdue?: boolean;
};

export default function FixedFundingBars({ data }: { data: FixedItem[] }) {
  if (!data.length) {
    return (
      <div className="card">
        <h3 className="text-sm mb-2" style={{ color: "var(--color-sage)" }}>Fixed Plan Funding</h3>
        <div className="muted text-sm">No fixed plans yet.</div>
      </div>
    );
  }

  const { ref, isInView } = useInView();
  const colorPalette = [
    "#3B82F6",
    "#F59E0B",
    "#EF4444",
    "#8B5CF6",
    "#06B6D4",
    "#F97316",
    "#EC4899",
    "#84CC16",
  ];
  const toRgba = (hex: string, alpha: number) => {
    const cleaned = hex.replace("#", "");
    const bigint = parseInt(cleaned, 16);
    const r = (bigint >> 16) & 255;
    const g = (bigint >> 8) & 255;
    const b = bigint & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  };
  return (
    <div className="card">
      <h3 className="text-sm mb-2" style={{ color: "var(--color-sage)" }}>Fixed Plan Funding</h3>
      <div className="chart-lg" ref={ref} aria-busy={!isInView}>
        {isInView ? (
          <ResponsiveContainer width="100%" height="100%" minHeight={320}>
            <BarChart data={data}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
              <XAxis dataKey="name" stroke="#94a3b8" />
              <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} stroke="#94a3b8" />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const row = payload[0]?.payload as FixedItem | undefined;
                  if (!row) return null;
                  const fundedLabel = `${Math.round(row.funded)}% (${fmtMoney(row.fundedCents)})`;
                  const remainingLabel = `${Math.round(row.remaining)}% (${fmtMoney(row.remainingCents)})`;
                  return (
                    <div
                      style={{
                        background: "#1F2937",
                        border: "1px solid #374151",
                        borderRadius: 8,
                        color: "#F9FAFB",
                        fontSize: "14px",
                        fontWeight: "500",
                        padding: "8px 12px",
                      }}
                    >
                      <div style={{ fontWeight: 600, marginBottom: 6 }}>{row.name}</div>
                      <div>Funded: {fundedLabel}</div>
                      <div>Remaining: {remainingLabel}</div>
                      {row.isOverdue && (
                        <div style={{ marginTop: 6, color: "#FCA5A5" }}>Overdue</div>
                      )}
                      {!row.isOverdue && row.aheadCents && row.aheadCents > 0 && (
                        <div style={{ marginTop: 6, color: "#86EFAC" }}>
                          Ahead {fmtMoney(row.aheadCents)}
                        </div>
                      )}
                    </div>
                  );
                }}
              />
              <Bar dataKey="funded" stackId="a" name="Funded">
                {data.map((entry, index) => (
                  <Cell key={`funded-${entry.name}`} fill={colorPalette[index % colorPalette.length]} />
                ))}
              </Bar>
              <Bar dataKey="remaining" stackId="a" name="Remaining">
                {data.map((entry, index) => {
                  const base = colorPalette[index % colorPalette.length];
                  return (
                    <Cell key={`remaining-${entry.name}`} fill={toRgba(base, 0.35)} />
                  );
                })}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <div className="h-full w-full rounded-xl border bg-[--color-panel]" />
        )}
      </div>
    </div>
  );
}
