import { http } from "./http";

export interface BudgetAllocationRequest {
  newIncomeCents: number;
  fixedExpensePercentage: number;
  postedAtISO?: string;
}

export interface BudgetAllocationResponse {
  fixedAllocations: Array<{
    fixedPlanId: string;
    amountCents: number;
    source: string;
  }>;
  variableAllocations: Array<{
    variableCategoryId: string;
    amountCents: number;
  }>;
  totalBudgetCents: number;
  fundedBudgetCents: number;
  availableBudgetCents: number;
  remainingBudgetCents: number;
  crisis: {
    active: boolean;
    plans: Array<{
      id: string;
      name: string;
      remainingCents: number;
      daysUntilDue: number;
      priority: number;
      allocatedCents: number;
    }>;
  };
  planStatesAfter: Array<{
    id: string;
    name: string;
    totalCents: number;
    fundedCents: number;
    remainingCents: number;
    daysUntilDue: number;
    isCrisis: boolean;
  }>;
}

export interface BudgetReconcileRequest {
  bankTotalCents: number;
}

export interface BudgetReconcileResponse {
  ok: boolean;
  deltaCents: number;
  currentTotalCents: number;
  newTotalCents: number;
}

export const budgetApi = {
  async allocate(data: BudgetAllocationRequest): Promise<BudgetAllocationResponse> {
    return http<BudgetAllocationResponse>("/budget/allocate", {
      method: "POST",
      body: data,
    });
  },
  
  async fund(data: BudgetAllocationRequest): Promise<BudgetAllocationResponse> {
    return http<BudgetAllocationResponse>("/budget/fund", {
      method: "POST",
      body: data,
    });
  },

  async reconcile(data: BudgetReconcileRequest): Promise<BudgetReconcileResponse> {
    return http<BudgetReconcileResponse>("/budget/reconcile", {
      method: "POST",
      body: data,
    });
  },
};
