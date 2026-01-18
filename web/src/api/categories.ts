import { apiDelete, apiPatch, apiPost } from "./http";

export type NewCategory = {
  name: string;
  percent: number;      // 0..100
  isSavings: boolean;
  priority: number;
};
export type UpdateCategory = Partial<NewCategory>;

export const categoriesApi = {
  create: (body: NewCategory) => apiPost<{ id: string }>("/variable-categories", body),
  update: (id: string, body: UpdateCategory) => apiPatch(`/variable-categories/${id}`, body),
  delete: (id: string) => apiDelete(`/variable-categories/${id}`),
  rebalance: () => apiPost<{ ok: boolean; applied?: boolean; totalBalance?: number }>("/variable-categories/rebalance", {}),
};
