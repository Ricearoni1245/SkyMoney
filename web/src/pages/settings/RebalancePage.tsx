import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { rebalanceApi, type RebalanceCategory } from "../../api/rebalance";
import CurrencyInput from "../../components/CurrencyInput";
import { useToast } from "../../components/Toast";

function sum(values: number[]) {
  return values.reduce((s, v) => s + (Number.isFinite(v) ? v : 0), 0);
}

export default function RebalancePage() {
  const { push } = useToast();
  const qc = useQueryClient();
  const { data, isLoading, refetch } = useQuery({
    queryKey: ["rebalance", "info"],
    queryFn: rebalanceApi.fetchInfo,
  });

  const [rows, setRows] = useState<Array<RebalanceCategory & { targetCents: number }>>([]);
  const [forceSavings, setForceSavings] = useState(false);
  const [adjustId, setAdjustId] = useState<string>("");
  const [adjustValue, setAdjustValue] = useState<string>("");

  useEffect(() => {
    if (data?.categories) {
      setRows(data.categories.map((c) => ({ ...c, targetCents: c.balanceCents })));
      setAdjustId(data.categories[0]?.id ?? "");
    }
  }, [data?.categories]);

  const available = data?.availableCents ?? 0;
  const total = useMemo(() => sum(rows.map((r) => r.targetCents)), [rows]);
  const savingsTotal = useMemo(
    () => sum(rows.filter((r) => r.isSavings).map((r) => r.targetCents)),
    [rows]
  );
  const savingsBefore = useMemo(
    () => sum(rows.filter((r) => r.isSavings).map((r) => r.balanceCents)),
    [rows]
  );

  const savingsFloor = Math.floor(available * 0.2);
  const maxSingle = Math.floor(available * 0.8);

  const errors: string[] = [];
  const warnings: string[] = [];
  if (rows.some((r) => r.targetCents < 0)) errors.push("No category can be negative.");
  if (available > 0 && rows.some((r) => r.targetCents > maxSingle))
    warnings.push("A category exceeds 80% of available.");
  if (total !== available) warnings.push(`Totals differ from available ($${(available / 100).toFixed(2)}).`);
  if ((savingsTotal < savingsBefore || savingsTotal < savingsFloor) && !forceSavings)
    errors.push("Confirm lowering savings / below 20% floor.");

  const canSubmit = errors.length === 0;

  const applyAdjustOne = () => {
    if (!adjustId) return;
    const desired = Math.round(Number(parseFloat(adjustValue || "0") * 100));
    if (!Number.isFinite(desired) || desired < 0) {
      push("err", "Enter a valid amount");
      return;
    }
    if (desired > available) {
      push("err", "Amount exceeds available budget");
      return;
    }
    const others = rows.filter((r) => r.id !== adjustId);
    if (others.length === 0) return;
    const remaining = available - desired;
    if (remaining < 0) {
      push("err", "Amount exceeds available budget");
      return;
    }

    const weightSum = others.reduce((s, o) => s + (o.percent || 1), 0) || others.length;
    const provisional = others.map((o) => {
      const exact = (remaining * (o.percent || 1)) / weightSum;
      const base = Math.floor(exact);
      return { id: o.id, base, frac: exact - base };
    });
    let distributed = provisional.reduce((s, p) => s + p.base, 0);
    let leftover = remaining - distributed;
    provisional
      .slice()
      .sort((a, b) => b.frac - a.frac)
      .forEach((p) => {
        if (leftover > 0) {
          p.base += 1;
          leftover -= 1;
        }
      });

    const next = rows.map((r) => ({ ...r }));
    provisional.forEach((p) => {
      const idx = next.findIndex((n) => n.id === p.id);
      if (idx >= 0) next[idx].targetCents = p.base;
    });
    const targetIdx = next.findIndex((n) => n.id === adjustId);
    if (targetIdx >= 0) next[targetIdx].targetCents = desired;

    setRows(next);
  };

  const submit = async () => {
    if (!canSubmit) {
      push("err", errors[0] ?? "Fix validation errors first");
      return;
    }
    const payload = {
      targets: rows.map((r) => ({ id: r.id, targetCents: r.targetCents })),
      forceLowerSavings: forceSavings,
    };
    try {
      await rebalanceApi.submit(payload);
      push("ok", "Rebalance applied");
      setForceSavings(false);
      setAdjustValue("");
      await qc.invalidateQueries({ queryKey: ["rebalance", "info"] });
      await refetch();
    } catch (err: any) {
      const msg = err?.body?.message || err?.message || "Rebalance failed";
      push("err", msg);
    }
  };

  if (isLoading || !data) return <div className="muted">Loading…</div>;

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h2 className="text-2xl font-semibold">Rebalance variable pool</h2>
        <p className="text-sm muted">
          Redistribute your current variable pool without changing future income percentages.
        </p>
      </header>

      <div className="card glass p-5 flex flex-wrap gap-6 items-center justify-between">
        <div className="space-y-1">
          <div className="text-xs uppercase tracking-wide muted">Available</div>
          <div className="text-2xl font-mono font-semibold">${(available / 100).toFixed(2)}</div>
        </div>
        <div className="space-y-1">
          <div className="text-xs uppercase tracking-wide muted">Totals</div>
          <div className="text-sm font-mono">
            ${(total / 100).toFixed(2)} / ${(available / 100).toFixed(2)}
          </div>
        </div>
        <div className="space-y-1">
          <div className="text-xs uppercase tracking-wide muted">Savings total</div>
          <div className="text-sm font-mono">${(savingsTotal / 100).toFixed(2)}</div>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={forceSavings}
            onChange={(e) => setForceSavings(e.target.checked)}
          />
          <span>Confirm lowering savings / below 20% floor</span>
        </label>
      </div>

      <div className="card p-5 space-y-4">
        <div className="flex flex-wrap gap-3 items-end">
          <div className="flex flex-col gap-1">
            <label className="text-xs uppercase tracking-wide muted">Adjust one category</label>
            <select
              className="input w-56"
              value={adjustId}
              onChange={(e) => setAdjustId(e.target.value)}
            >
              {rows.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} {r.isSavings ? "(Savings)" : ""}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs uppercase tracking-wide muted">Amount</label>
            <input
              className="input w-40"
              type="number"
              min={0}
              step="0.01"
              value={adjustValue}
              onChange={(e) => setAdjustValue(e.target.value)}
              placeholder="0.00"
            />
          </div>
          <button className="btn primary" type="button" onClick={applyAdjustOne}>
            Apply helper
          </button>
        </div>

        <div className="overflow-auto rounded-2xl border border-[--color-border]/50 bg-[--color-panel]">
          <table className="w-full text-sm">
            <thead className="bg-[--color-surface]">
              <tr className="text-left">
                <th className="py-3 px-4 text-xs uppercase tracking-wide muted">Category</th>
                <th className="py-3 px-4 text-xs uppercase tracking-wide muted">Current</th>
                <th className="py-3 px-4 text-xs uppercase tracking-wide muted">Percent</th>
                <th className="py-3 px-4 text-xs uppercase tracking-wide muted">Target</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t border-[--color-border]/30">
                  <td className="py-3 px-4 font-medium flex items-center gap-2">
                    {row.name}
                    {row.isSavings ? <span className="badge badge-ghost">Savings</span> : null}
                  </td>
                  <td className="py-3 px-4 font-mono">${(row.balanceCents / 100).toFixed(2)}</td>
                  <td className="py-3 px-4">{row.percent}%</td>
                  <td className="py-3 px-4">
                    <CurrencyInput
                      className="input w-32"
                      valueCents={row.targetCents}
                      onChange={(cents) =>
                        setRows((prev) =>
                          prev.map((r) => (r.id === row.id ? { ...r, targetCents: cents } : r))
                        )
                      }
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {errors.length > 0 && (
        <div className="toast-err space-y-1">
          {errors.map((err) => (
            <div key={err}>{err}</div>
          ))}
        </div>
      )}

      {warnings.length > 0 && (
        <div className="toast-warn space-y-1">
          {warnings.map((w) => (
            <div key={w}>{w}</div>
          ))}
        </div>
      )}

      <div className="flex gap-3">
        <button className="btn primary" type="button" onClick={submit} disabled={!canSubmit}>
          Apply rebalance
        </button>
        <button
          className="btn ghost"
          type="button"
          onClick={async () => {
            setForceSavings(false);
            setAdjustValue("");
            const refreshed = await refetch();
            if (refreshed.data?.categories) {
              setRows(refreshed.data.categories.map((c) => ({ ...c, targetCents: c.balanceCents })));
              setAdjustId(refreshed.data.categories[0]?.id ?? "");
            }
          }}
        >
          Reset
        </button>
      </div>
    </div>
  );
}
