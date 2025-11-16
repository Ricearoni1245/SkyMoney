import React from "react";
import { useDashboard } from "../hooks/useDashboard";

export default function PercentGuard() {
  const dash = useDashboard();
  const total = dash.data?.percentTotal ?? 0;

  if (dash.isLoading) return null;
  if (total === 100) return null;

  return (
    <div className="toast-err">
      Variable category percents must sum to <strong>100%</strong> (currently {total}%).
      Adjust them before recording income.
    </div>
  );
}
