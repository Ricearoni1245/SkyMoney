import { apiGet, apiPost } from "./http";

export type RebalanceCategory = {
  id: string;
  name: string;
  percent: number;
  isSavings: boolean;
  balanceCents: number;
};

export type RebalanceInfo = {
  ok: boolean;
  availableCents: number;
  categories: RebalanceCategory[];
};

export type ManualRebalanceBody = {
  targets: Array<{ id: string; targetCents: number }>;
  forceLowerSavings?: boolean;
  confirmOver80?: boolean;
};

export const rebalanceApi = {
  fetchInfo: () => apiGet<RebalanceInfo>("/variable-categories/manual-rebalance"),
  submit: (body: ManualRebalanceBody) =>
    apiPost<RebalanceInfo>("/variable-categories/manual-rebalance", body),
};
