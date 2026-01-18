import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiPost } from "../api/http";

export type IncomeResult = {
  fixedAllocations: Array<{ fixedPlanId: string; amountCents: number }>;
  variableAllocations: Array<{ variableCategoryId: string; amountCents: number }>;
  remainingUnallocatedCents: number;
};

export type AllocationOverrideInput = {
  type: "fixed" | "variable";
  id: string;
  amountCents: number;
};

export type CreateIncomeInput = {
  amountCents: number;
  overrides?: AllocationOverrideInput[];
  occurredAtISO?: string;
  note?: string;
};

export function useCreateIncome() {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: (body: CreateIncomeInput) => apiPost<IncomeResult>("/income", body),
    onSuccess: () => {
      // Invalidate dashboard to refresh plan states after income posting
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}
