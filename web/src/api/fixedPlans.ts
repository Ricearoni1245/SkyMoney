import { request } from "./client";

export type NewPlan = {
  name: string;
  totalCents: number;   // >= 0
  fundedCents?: number; // optional, default 0
  priority: number;     // int
  dueOn: string;        // ISO date
};
export type UpdatePlan = Partial<NewPlan>;

export const fixedPlansApi = {
  create: (body: NewPlan) =>
    request<{ id: number }>("/fixed-plans", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  update: (id: number, body: UpdatePlan) =>
    request(`/fixed-plans/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  delete: (id: number) =>
    request(`/fixed-plans/${id}`, { method: "DELETE" }),
};