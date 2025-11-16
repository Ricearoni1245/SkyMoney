import { useQuery } from "@tanstack/react-query";
import { apiGet } from "../api/http";

export type TxItem = {
  id: string;
  kind: "variable_spend" | "fixed_payment";
  amountCents: number;
  occurredAt: string;
};

export type TxListResponse = {
  items: TxItem[];
  page: number;
  limit: number;
  total: number;
};

export type TxQueryParams = {
  page: number;
  limit: number;
  q?: string;
  from?: string;
  to?: string;
  kind?: "variable_spend" | "fixed_payment";
};

export function useTransactionsQuery(params: TxQueryParams) {
  return useQuery({
    queryKey: ["transactions", params],
    queryFn: () => apiGet<TxListResponse>("/transactions", params),
    placeholderData: (previousData) => previousData,
  });
}
