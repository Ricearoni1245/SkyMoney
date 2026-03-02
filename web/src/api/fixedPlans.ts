import { apiDelete, apiGet, apiPatch, apiPost } from "./http";

export type PaymentScheduleInput = {
  dayOfMonth?: number;
  dayOfWeek?: number;
  everyNDays?: number;
  minFundingPercent?: number;
};

export type NewPlan = {
  name: string;
  totalCents: number;   // >= 0
  fundedCents?: number; // optional, default 0
  amountMode?: "fixed" | "estimated";
  estimatedCents?: number | null;
  priority: number;     // int
  dueOn: string;        // ISO date
  frequency?: "one-time" | "weekly" | "biweekly" | "monthly";
  autoPayEnabled?: boolean;
  paymentSchedule?: PaymentScheduleInput | null;
  nextPaymentDate?: string | null;
  maxRetryAttempts?: number;
};
export type UpdatePlan = Partial<NewPlan>;

export type TrueUpActualResult = {
  ok: boolean;
  planId: string;
  amountMode: "estimated";
  previousTargetCents: number;
  actualCents: number;
  deltaCents: number;
  autoPulledCents: number;
  refundedCents: number;
  remainingShortfallCents: number;
  fundedCents: number;
  totalCents: number;
};

export const fixedPlansApi = {
  create: (body: NewPlan) => apiPost<{ id: string }>("/fixed-plans", body),
  update: (id: string, body: UpdatePlan) =>
    apiPatch(`/fixed-plans/${id}`, body),
  delete: (id: string) => apiDelete(`/fixed-plans/${id}`),
  due: (query?: { asOf?: string; daysAhead?: number }) =>
    apiGet<{ items: Array<{ id: string; name: string; dueOn: string; remainingCents: number; percentFunded: number; isDue: boolean; isOverdue: boolean }>; asOfISO: string }>(
      "/fixed-plans/due",
      query as any
    ),
  attemptFinalFunding: (id: string) =>
    apiPost<{
      ok: boolean;
      planId: string;
      status: "fully_funded" | "overdue";
      fundedCents: number;
      totalCents: number;
      isOverdue: boolean;
      overdueAmount?: number;
      message: string;
    }>(`/fixed-plans/${id}/attempt-final-funding`, {}),
  payNow: (
    id: string,
    body: {
      occurredAtISO?: string;
      overrideDueOnISO?: string;
      fundingSource?: "funded" | "savings" | "deficit";
      savingsCategoryId?: string;
      note?: string;
    }
  ) =>
    apiPost<{
      ok: boolean;
      planId: string;
      transactionId: string;
      nextDueOn: string | null;
      savingsUsed: boolean;
      deficitCovered: boolean;
      shortageCents: number;
    }>(`/fixed-plans/${id}/pay-now`, body),
  markUnpaid: (id: string) =>
    apiPatch<{
      ok: boolean;
      planId: string;
      isOverdue: boolean;
      overdueAmount: number;
    }>(`/fixed-plans/${id}/mark-unpaid`, {}),
  fundFromAvailable: (id: string) =>
    apiPost<{
      ok: boolean;
      planId: string;
      funded: boolean;
      fundedAmountCents: number;
      fundedCents: number;
      totalCents: number;
      availableBudget?: number;
      message: string;
    }>(`/fixed-plans/${id}/fund-from-available`, {}),
  catchUpFunding: (id: string) =>
    apiPost<{
      ok: boolean;
      planId: string;
      funded: boolean;
      fundedAmountCents: number;
      fundedCents: number;
      totalCents: number;
      availableBudget?: number;
      message: string;
    }>(`/fixed-plans/${id}/catch-up-funding`, {}),
  trueUpActual: (id: string, body: { actualCents: number }) =>
    apiPost<TrueUpActualResult>(`/fixed-plans/${id}/true-up-actual`, body),
};
