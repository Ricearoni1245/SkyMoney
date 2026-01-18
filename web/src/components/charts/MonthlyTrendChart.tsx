import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from "recharts";
import { useInView } from "../../hooks/useInView";

export type TrendPoint = { monthKey: string; label: string; incomeCents: number; spendCents: number };

const currency = (value: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);

export default function MonthlyTrendChart({ data }: { data: TrendPoint[] }) {
  if (!data.length) {
    return (
      <div className="card">
        <h3 className="section-title mb-2">Monthly Trend</h3>
        <div className="muted text-sm">No data yet. Add income or spending to see history.</div>
      </div>
    );
  }

  const normalized = data.map((point) => ({
    label: point.label,
    income: point.incomeCents / 100,
    spend: point.spendCents / 100,
  }));
  const { ref, isInView } = useInView();

  return (
    <div className="card">
      <h3 className="section-title mb-2">Monthly Trend</h3>
      <div className="chart-lg" ref={ref} aria-busy={!isInView}>
        {isInView ? (
          <ResponsiveContainer width="100%" height="100%" minHeight={320}>
            <LineChart data={normalized} margin={{ top: 16, right: 24, left: 0, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
              <XAxis dataKey="label" stroke="#94a3b8" />
              <YAxis stroke="#94a3b8" tickFormatter={(v) => currency(v)} width={90} />
              <Tooltip
                formatter={(value: number) => currency(value)}
                contentStyle={{ 
                  background: "#1F2937", 
                  border: "1px solid #374151", 
                  borderRadius: 8, 
                  color: "#F9FAFB",
                  fontSize: "14px",
                  fontWeight: "500"
                }}
              />
              <Legend />
              <Line type="monotone" dataKey="income" name="Income" stroke="#16a34a" strokeWidth={3} dot={{ r: 4 }} />
              <Line type="monotone" dataKey="spend" name="Spend" stroke="#f97316" strokeWidth={3} dot={{ r: 4 }} />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <div className="h-full w-full rounded-xl border bg-[--color-panel]" />
        )}
      </div>
    </div>
  );
}
