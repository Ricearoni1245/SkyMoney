import { useMutation, useQueryClient } from "@tanstack/react-query";
import { categoriesApi, type NewCategory, type UpdateCategory } from "../api/categories";

const DASHBOARD_KEY = ["dashboard"];

export function useCategories() {
  const qc = useQueryClient();
  const snap = qc.getQueryData<any>(DASHBOARD_KEY);
  return snap?.variableCategories ?? [];
}

export function useCreateCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: NewCategory) => categoriesApi.create(body),
    onMutate: async (vars) => {
      await qc.cancelQueries({ queryKey: DASHBOARD_KEY });
      const prev = qc.getQueryData<any>(DASHBOARD_KEY);
      if (prev) {
        const optimistic = {
          ...prev,
          variableCategories: [
            ...prev.variableCategories,
            {
              id: `temp-${Math.random().toString(36).slice(2)}`,
              balanceCents: 0,
              ...vars,
            },
          ]
        };
        qc.setQueryData(DASHBOARD_KEY, optimistic);
      }
      return { prev };
    },
    onError: (_err, _vars, ctx) => ctx?.prev && qc.setQueryData(DASHBOARD_KEY, ctx.prev),
    onSuccess: () => qc.invalidateQueries({ queryKey: DASHBOARD_KEY })
  });
}

export function useUpdateCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateCategory }) =>
      categoriesApi.update(id, body),
    onMutate: async ({ id, body }) => {
      await qc.cancelQueries({ queryKey: DASHBOARD_KEY });
      const prev = qc.getQueryData<any>(DASHBOARD_KEY);
      if (prev) {
        const optimistic = {
          ...prev,
          variableCategories: prev.variableCategories.map((c: any) =>
            c.id === id ? { ...c, ...body } : c
          )
        };
        qc.setQueryData(DASHBOARD_KEY, optimistic);
      }
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(DASHBOARD_KEY, ctx.prev),
    onSuccess: () => qc.invalidateQueries({ queryKey: DASHBOARD_KEY })
  });
}

export function useDeleteCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => categoriesApi.delete(id),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: DASHBOARD_KEY });
      const prev = qc.getQueryData<any>(DASHBOARD_KEY);
      if (prev) {
        const optimistic = {
          ...prev,
          variableCategories: prev.variableCategories.filter((c: any) => c.id !== id)
        };
        qc.setQueryData(DASHBOARD_KEY, optimistic);
      }
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(DASHBOARD_KEY, ctx.prev),
    onSuccess: () => qc.invalidateQueries({ queryKey: DASHBOARD_KEY })
  });
}
