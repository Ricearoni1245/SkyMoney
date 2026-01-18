import type { FixedPlan, VariableCategory } from "../hooks/useDashboard";

export type { FixedPlan, VariableCategory };

export function previewAllocation(
  amountCents: number,
  fixedPlans: FixedPlan[],
  variableCategories: VariableCategory[]
) {
  let remaining = Math.max(0, amountCents | 0);

  // Fixed pass: fill by priority then due date order (assume arrays are already sorted on the server;
  // this is just a local fallback).
  const fixedSorted = [...fixedPlans].sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    return new Date(a.dueOn).getTime() - new Date(b.dueOn).getTime();
  });

  const fixed: Array<{ id: string; name: string; amountCents: number }> = [];
  for (const p of fixedSorted) {
    if (remaining <= 0) break;
    const total = BigInt(p.totalCents ?? 0);
    const funded = BigInt(p.fundedCents ?? 0);
    const needBig = total - funded;
    const need = Number(needBig > 0n ? needBig : 0n);
    if (need <= 0) continue;
    const give = Math.min(need, remaining);
    fixed.push({ id: p.id, name: p.name, amountCents: give });
    remaining -= give;
  }

  // Variable pass: largest remainder; savings-first on ties; then by priority then name.
  const variable: Array<{ id: string; name: string; amountCents: number }> = [];
  const cats = [...variableCategories].sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    return a.name.localeCompare(b.name);
  });

  if (remaining > 0 && cats.length > 0) {
    const totalPercent = cats.reduce((s, c) => s + (c.percent || 0), 0);
    const normCats =
      totalPercent === 100
        ? cats
        : cats.map((c) => ({
            ...c,
            percent: totalPercent > 0 ? (c.percent * 100) / totalPercent : 0,
          }));

    const base: number[] = new Array(normCats.length).fill(0);
    const tie: { idx: number; remainder: number; isSavings: boolean; priority: number; name: string }[] = [];
    let sumBase = 0;

    normCats.forEach((c, idx) => {
      const exact = (remaining * c.percent) / 100;
      const floor = Math.floor(exact);
      base[idx] = floor;
      sumBase += floor;
      tie.push({ idx, remainder: exact - floor, isSavings: !!c.isSavings, priority: c.priority, name: c.name });
    });

    let leftovers = remaining - sumBase;
    tie.sort((a, b) => {
      if (a.isSavings !== b.isSavings) return a.isSavings ? -1 : 1;
      if (a.remainder !== b.remainder) return b.remainder - a.remainder;
      if (a.priority !== b.priority) return a.priority - b.priority;
      return a.name.localeCompare(b.name);
    });
    for (let i = 0; i < tie.length && leftovers > 0; i++, leftovers--) base[tie[i].idx] += 1;

    normCats.forEach((c, idx) => {
      const give = base[idx] || 0;
      if (give > 0) variable.push({ id: c.id, name: c.name, amountCents: give });
    });

    remaining = leftovers;
  }

  return { fixed, variable, unallocatedCents: Math.max(0, remaining) };
}
