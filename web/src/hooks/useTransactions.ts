// web/src/hooks/useTransaction.ts
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { apiPost, apiPatch, apiDelete } from "../api/http";

const Tx = z
  .object({
    kind: z.enum(["variable_spend", "fixed_payment"]),
    amountCents: z.number().int().positive(),
    occurredAtISO: z.string().datetime(),
    categoryId: z.string().min(1).optional(),
    planId: z.string().min(1).optional(),
    note: z.string().trim().max(500).optional(),
    receiptUrl: z
      .union([z.string().trim().url().max(2048), z.literal("")])
      .optional(),
    isReconciled: z.boolean().optional(),
    allowOverdraft: z.boolean().optional(),
    useAvailableBudget: z.boolean().optional(),
  })
  .superRefine((v, ctx) => {
    const isVar = v.kind === "variable_spend";
    if (isVar && !v.categoryId && !v.useAvailableBudget) {
      ctx.addIssue({ code: "custom", message: "categoryId required" });
    }
    if (!isVar && !v.planId) ctx.addIssue({ code: "custom", message: "planId required" });
  });
export type TxInput = z.infer<typeof Tx>;

export function useCreateTransaction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: TxInput) =>
      apiPost("/transactions", Tx.parse(input)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["transactions"] }); // ensure list refreshes if open
    },
  });
}

const TxPatch = z
  .object({
    id: z.string().min(1),
    note: z.string().trim().max(500).optional(),
    receiptUrl: z.string().trim().url().max(2048).optional(),
    isReconciled: z.boolean().optional(),
  })
  .refine(
    (payload) =>
      payload.note !== undefined ||
      payload.receiptUrl !== undefined ||
      payload.isReconciled !== undefined,
    { message: "No fields to update" }
  );
export type TxPatchInput = z.infer<typeof TxPatch>;

export function useUpdateTransaction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: TxPatchInput) => {
      const { id, ...data } = TxPatch.parse(input);
      return apiPatch(`/transactions/${id}`, data);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["transactions"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useDeleteTransaction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => apiDelete(`/transactions/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["transactions"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}
