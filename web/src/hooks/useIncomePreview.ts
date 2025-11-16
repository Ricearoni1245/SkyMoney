import { useQuery } from "@tanstack/react-query";
import { apiPost } from "../api/http";

export type PreviewAlloc = { id: string; name: string; amountCents: number };
export type IncomePreview = {
  fixed: PreviewAlloc[];
  variable: PreviewAlloc[];
  unallocatedCents: number;
};

export function useIncomePreview(amountCents: number) {
  return useQuery({
    queryKey: ["income-preview", amountCents],
    enabled: amountCents > 0,
    queryFn: () =>
      apiPost<IncomePreview>("/income/preview", { amountCents }),
  });
}
