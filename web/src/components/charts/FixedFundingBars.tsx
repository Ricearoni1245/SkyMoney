import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from "recharts";

export type FixedItem = { name: string; funded: number; remaining: number };

export default function FixedFundingBars({ data }: { data: FixedItem[] }) {
  if (!data.length) {
    return (
      <div className="card">
        <h3 className="text-sm mb-2" style={{ color: "var(--color-sage)" }}>Fixed Plan Funding</h3>
        <div className="muted text-sm">No fixed plans yet.</div>
      </div>
    );
  }
  return (
    <div className="card">
      <h3 className="text-sm mb-2" style={{ color: "var(--color-sage)" }}>Fixed Plan Funding</h3>
      <div className="chart-lg">
        <ResponsiveContainer>
          <BarChart data={data} stackOffset="expand">
            <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
            <XAxis dataKey="name" stroke="#94a3b8" />
            <YAxis tickFormatter={(v) => `${Math.round(Number(v) * 100)}%`} stroke="#94a3b8" />
            <Tooltip formatter={(v: number) => `${Math.round(Number(v) * 100)}%`} contentStyle={{ background: "#111827", border: "1px solid #111827", borderRadius: 12, color: "#E7E3D7" }} />
            <Legend />
            <Bar dataKey="funded" stackId="a" fill="#165F46" name="Funded" />
            <Bar dataKey="remaining" stackId="a" fill="#374151" name="Remaining" />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}