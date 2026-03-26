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
  trendWindow?: {
    page: number;
    months: number;
    canGoNewer: boolean;
    canGoOlder: boolean;
    hasTransactionsOlderThanSixMonths: boolean;
    startLabel: string;
    endLabel: string;
    label: string;
  };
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

export type DashboardQueryOptions = {
  trendPage?: number;
  trendMonths?: number;
};

export function useDashboard(enabled = true, options?: DashboardQueryOptions) {
  const trendPage = Math.max(0, options?.trendPage ?? 0);
  const trendMonths = Math.min(12, Math.max(1, options?.trendMonths ?? 6));

  return useQuery({
    queryKey: ["dashboard", trendPage, trendMonths],
    queryFn: () =>
      apiGet<DashboardResponse>("/dashboard", {
        trendPage,
        trendMonths,
      }),
    staleTime: 10_000,
    enabled,
  });
}
