import { useMutation, useQueryClient } from "@tanstack/react-query";
import { fixedPlansApi, type NewPlan, type UpdatePlan } from "../api/fixedPlans";

const DASH = ["dashboard"];

export function useCreatePlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: NewPlan) => fixedPlansApi.create(body),
    onMutate: async (vars) => {
      await qc.cancelQueries({ queryKey: DASH });
      const prev = qc.getQueryData<any>(DASH);
      if (prev) {
        const optimistic = {
          ...prev,
          fixedPlans: [
            ...prev.fixedPlans,
            {
              id: `temp-${Math.random().toString(36).slice(2)}`,
              fundedCents: Math.min(vars.fundedCents ?? 0, vars.totalCents),
              ...vars,
            },
          ],
        };
        qc.setQueryData(DASH, optimistic);
      }
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(DASH, ctx.prev),
    onSuccess: () => qc.invalidateQueries({ queryKey: DASH }),
  });
}

export function useUpdatePlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdatePlan }) =>
      fixedPlansApi.update(id, body),
    onMutate: async ({ id, body }) => {
      await qc.cancelQueries({ queryKey: DASH });
      const prev = qc.getQueryData<any>(DASH);
      if (prev) {
        const optimistic = {
          ...prev,
          fixedPlans: prev.fixedPlans.map((p: any) =>
            p.id === id
              ? {
                  ...p,
                  ...body,
                  fundedCents: Math.min(
                    "fundedCents" in (body || {}) ? (body as any).fundedCents ?? p.fundedCents : p.fundedCents,
                    "totalCents" in (body || {}) ? (body as any).totalCents ?? p.totalCents : p.totalCents
                  ),
                }
              : p
          ),
        };
        qc.setQueryData(DASH, optimistic);
      }
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(DASH, ctx.prev),
    onSuccess: () => qc.invalidateQueries({ queryKey: DASH }),
  });
}

export function useDeletePlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fixedPlansApi.delete(id),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: DASH });
      const prev = qc.getQueryData<any>(DASH);
      if (prev) {
        const optimistic = {
          ...prev,
          fixedPlans: prev.fixedPlans.filter((p: any) => p.id !== id),
        };
        qc.setQueryData(DASH, optimistic);
      }
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(DASH, ctx.prev),
    onSuccess: () => qc.invalidateQueries({ queryKey: DASH }),
  });
}
