// web/src/components/charts/VariableAllocationDonut.tsx
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend } from "recharts";
import { useInView } from "../../hooks/useInView";

export type VariableSlice = { name: string; value: number; isSavings: boolean };

export default function VariableAllocationDonut({ data }: { data: VariableSlice[] }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  const savingsTotal = data.filter((d) => d.isSavings).reduce((s, d) => s + d.value, 0);
  const savingsPercent = total > 0 ? Math.round((savingsTotal / total) * 100) : 0;
  const { ref, isInView } = useInView();
  if (!data.length || total === 0) {
    return (
      <div className="card">
        <h3 className="text-sm mb-2" style={{ color: "var(--color-sage)" }}>Variable Allocation</h3>
        <div className="muted text-sm">No categories configured yet.</div>
      </div>
    );
  }

  // Color palette for variable categories with savings highlighting
  const colorPalette = [
    "#3B82F6", // bright blue
    "#F59E0B", // amber/gold
    "#EF4444", // red
    "#8B5CF6", // purple
    "#06B6D4", // cyan
    "#F97316", // orange
    "#EC4899", // pink
    "#84CC16", // lime green
  ];
  
  const savingsColors = {
    primary: "#10B981", // emerald-500 (brighter)
    accent: "#059669",  // emerald-600 (darker alternate)
  };
  
  const getColor = (index: number, isSavings: boolean) => {
    if (isSavings) {
      return index % 2 === 0 ? savingsColors.primary : savingsColors.accent;
    }
    return colorPalette[index % colorPalette.length];
  };

  return (
    <div className="card">
      <h3 className="text-sm mb-2" style={{ color: "var(--color-sage)" }}>Variable Allocation</h3>
      <div className="chart-md" ref={ref} aria-busy={!isInView}>
        {isInView ? (
          <ResponsiveContainer width="100%" height="100%" minHeight={240}>
            <PieChart>
              <Pie data={data} dataKey="value" nameKey="name" innerRadius={70} outerRadius={100} stroke="#0B1020" strokeWidth={2}>
                {data.map((d, i) => <Cell key={i} fill={getColor(i, d.isSavings)} />)}
              </Pie>
              <text x="50%" y="46%" textAnchor="middle" dominantBaseline="middle" fill="var(--color-text)" fontSize="16" fontWeight="600">
                {Math.round(total)}%
              </text>
              <text x="50%" y="58%" textAnchor="middle" dominantBaseline="middle" fill="var(--color-muted)" fontSize="12" fontWeight="500">
                Savings {savingsPercent}%
              </text>
              <Tooltip 
                content={({ active, payload }) => {
                  if (active && payload && payload.length) {
                    const data = payload[0];
                    return (
                      <div style={{
                        background: "#1F2937",
                        border: "1px solid #374151",
                        borderRadius: "8px",
                        padding: "8px 12px",
                        color: "#F9FAFB",
                        fontSize: "14px",
                        fontWeight: "500",
                        boxShadow: "0 4px 6px -1px rgba(0, 0, 0, 0.1)"
                      }}>
                        <p style={{ margin: 0, color: "#F9FAFB" }}>
                          {data.name}: {data.value}%
                        </p>
                      </div>
                    );
                  }
                  return null;
                }}
              />
              <Legend 
                verticalAlign="bottom" 
                height={24}
                wrapperStyle={{ color: "#F9FAFB" }}
              />
            </PieChart>
          </ResponsiveContainer>
        ) : (
          <div className="h-full w-full rounded-xl border bg-[--color-panel]" />
        )}
      </div>
    </div>
  );
}
