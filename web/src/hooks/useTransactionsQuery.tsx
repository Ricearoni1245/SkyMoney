import { useQuery } from "@tanstack/react-query";
import { apiGet } from "../api/http";

export type TxItem = {
  id: string;
  kind: "variable_spend" | "fixed_payment";
  amountCents: number;
  occurredAt: string;
  categoryId?: string | null;
  categoryName?: string | null;
  planId?: string | null;
  planName?: string | null;
  note?: string | null;
  receiptUrl?: string | null;
  isReconciled: boolean;
  isAutoPayment?: boolean;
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
  bucketId?: string;
  sort?: "date" | "amount" | "kind" | "bucket";
  direction?: "asc" | "desc";
};

export function useTransactionsQuery(params: TxQueryParams) {
  return useQuery({
    queryKey: ["transactions", params],
    queryFn: () => apiGet<TxListResponse>("/transactions", params),
    placeholderData: (previousData) => previousData,
  });
}

export function fetchTransactions(params: TxQueryParams) {
  return apiGet<TxListResponse>("/transactions", params);
}
