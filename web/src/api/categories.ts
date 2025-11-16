import { request } from "./client";

export type NewCategory = {
  name: string;
  percent: number;      // 0..100
  isSavings: boolean;
  priority: number;
};
export type UpdateCategory = Partial<NewCategory>;

export const categoriesApi = {
  create: (body: NewCategory) =>
    request<{ id: number }>("/variable-categories", {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "Content-Type": "application/json" }
    }),

  update: (id: number, body: UpdateCategory) =>
    request(`/variable-categories/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
      headers: { "Content-Type": "application/json" }
    }),

  delete: (id: number) =>
    request(`/variable-categories/${id}`, {
      method: "DELETE"
    })
};