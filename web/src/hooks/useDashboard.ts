import { useQuery } from "@tanstack/react-query";
import { apiGet } from "../api/http";

export type VariableCategory = {
  id: string;
  name: string;
  percent: number;
  priority: number;
  isSavings: boolean;
  balanceCents?: number;
  savingsTargetCents?: number | null;
};

export type FixedPlan = {
  id: string;
  name: string;
  priority: number;
  totalCents: number;
  fundedCents: number;
  dueOn: string;
  cycleStart: string;
  periodDays?: number;
  autoRollover?: boolean;
  lastRollover?: string | null;
  autoPayEnabled?: boolean;
  paymentSchedule?: {
    frequency: string;
    dayOfMonth?: number;
    customDays?: number;
    minFundingPercent?: number;
  } | null;
  nextPaymentDate?: string | null;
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
  monthlyTrend: Array<{
    monthKey: string;
    label: string;
    incomeCents: number;
    spendCents: number;
  }>;
  upcomingPlans: Array<{ id: string; name: string; dueOn: string; remainingCents: number }>;
  savingsTargets: Array<{
    id: string;
    name: string;
    balanceCents: number;
    targetCents: number;
    percent: number;
  }>;
  hasBudgetSetup: boolean;
  user: { 
    id: string; 
    email: string | null; 
    displayName: string | null;
    incomeType?: "regular" | "irregular";
    incomeFrequency?: "weekly" | "biweekly" | "monthly";
    timezone?: string; // IANA timezone identifier
    firstIncomeDate?: string | null;
    fixedExpensePercentage?: number;
  };
  crisis?: {
    active: boolean;
  };
};

export function useDashboard(enabled = true) {
  return useQuery({
    queryKey: ["dashboard"],
    queryFn: () => apiGet<DashboardResponse>("/dashboard"),
    staleTime: 10_000,
    enabled,
  });
}
