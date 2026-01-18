import { useQuery } from "@tanstack/react-query";
import { apiGet } from "../api/http";

export type IncomeHistoryEntry = {
  id: string;
  postedAt: string;
  amountCents: number;
  fixedTotal: number;
  variableTotal: number;
};

export function useIncomeHistory() {
  return useQuery({
    queryKey: ["income", "history"],
    queryFn: () => apiGet<IncomeHistoryEntry[]>("/income/history"),
    staleTime: 60_000,
  });
}
