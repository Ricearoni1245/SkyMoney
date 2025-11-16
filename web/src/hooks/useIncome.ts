import { useMutation } from "@tanstack/react-query";
import { apiPost } from "../api/http";

export type IncomeResult = {
  fixedAllocations: Array<{ fixedPlanId: string; amountCents: number }>;
  variableAllocations: Array<{ variableCategoryId: string; amountCents: number }>;
  remainingUnallocatedCents: number;
};

export function useCreateIncome() {
  return useMutation({
    mutationFn: (body: { amountCents: number }) =>
      apiPost<IncomeResult>("/income", body),
  });
}
