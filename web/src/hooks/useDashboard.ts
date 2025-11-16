import { useQuery } from "@tanstack/react-query";
import { apiGet } from "../api/http";

export type VariableCategory = {
  id: string;
  name: string;
  percent: number;
  priority: number;
  isSavings: boolean;
  balanceCents?: number;
};

export type FixedPlan = {
  id: string;
  name: string;
  priority: number;
  totalCents?: number;
  fundedCents?: number;
  dueOn: string;
};

export type Tx = {
  id: string;
  kind: "variable_spend" | "fixed_payment";
  amountCents: number;
  occurredAt: string;
};

export type DashboardResponse = {
  totals: {
    incomeCents: number;
    variableBalanceCents: number;
    fixedRemainingCents: number;
  };
  percentTotal: number;
  variableCategories: VariableCategory[];
  fixedPlans: FixedPlan[];
  recentTransactions: Tx[];
};

export function useDashboard() {
  return useQuery({
    queryKey: ["dashboard"],
    queryFn: () => apiGet<DashboardResponse>("/dashboard"),
    staleTime: 10_000,
  });
}
