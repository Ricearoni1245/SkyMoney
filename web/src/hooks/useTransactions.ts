// web/src/hooks/useTransaction.ts
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { api } from "../api/client";

const Tx = z.object({
  kind: z.enum(["variable_spend", "fixed_payment"]),
  amountCents: z.number().int().positive(),
  occurredAtISO: z.string().datetime(),
  variableCategoryId: z.number().int().optional(),
  fixedPlanId: z.number().int().optional()
}).superRefine((v, ctx) => {
  const isVar = v.kind === "variable_spend";
  if (isVar && !v.variableCategoryId) ctx.addIssue({ code: "custom", message: "variableCategoryId required" });
  if (!isVar && !v.fixedPlanId) ctx.addIssue({ code: "custom", message: "fixedPlanId required" });
});
export type TxInput = z.infer<typeof Tx>;

export function useCreateTransaction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: TxInput) => api.post("/transactions", Tx.parse(input)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["transactions"] }); // ensure list refreshes if open
    }
  });
}
