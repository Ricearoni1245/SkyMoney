import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { rebalanceApi, type RebalanceCategory } from "../../api/rebalance";
import CurrencyInput from "../../components/CurrencyInput";
import { useToast } from "../../components/Toast";

const REBALANCE_SCROLL_NUDGE_SEEN_KEY = "rebalance.scroll.nudge.v1";

function sum(values: number[]) {
  return values.reduce((s, v) => s + (Number.isFinite(v) ? v : 0), 0);
}

function normalizeTargetsToAvailable(
  rows: Array<RebalanceCategory & { targetCents: number }>,
  available: number
) {
  const next = rows.map((r) => ({ ...r, targetCents: Math.max(0, Math.floor(r.targetCents || 0)) }));
  const total = sum(next.map((r) => r.targetCents));
  const diff = available - total;
  if (diff === 0) return next;

  if (diff > 0) {
    const idx = next
      .map((r, i) => ({ i, p: r.percent, t: r.targetCents }))
      .sort((a, b) => b.p - a.p || b.t - a.t)[0]?.i;
    if (idx === undefined) return null;
    next[idx].targetCents += diff;
    return next;
  }

  let needed = -diff;
  const order = next
    .map((r, i) => ({ i, t: r.targetCents }))
    .sort((a, b) => b.t - a.t);
  for (const o of order) {
    if (needed <= 0) break;
    const take = Math.min(next[o.i].targetCents, needed);
    next[o.i].targetCents -= take;
    needed -= take;
  }
  if (needed > 0) return null;
  return next;
}

export default function RebalancePage() {
  const { push } = useToast();
  const qc = useQueryClient();
  const { data, isLoading, refetch } = useQuery({
    queryKey: ["rebalance", "info"],
    queryFn: rebalanceApi.fetchInfo,
  });

  const [rows, setRows] = useState<Array<RebalanceCategory & { targetCents: number }>>([]);
  const [adjustId, setAdjustId] = useState<string>("");
  const [adjustValue, setAdjustValue] = useState<string>("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const tableScrollRef = useRef<HTMLDivElement | null>(null);
  const [scrollCue, setScrollCue] = useState({ left: false, right: false });

  useEffect(() => {
    if (data?.categories) {
      setRows(data.categories.map((c) => ({ ...c, targetCents: c.balanceCents })));
      setAdjustId(data.categories[0]?.id ?? "");
    }
  }, [data?.categories]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.localStorage.getItem(REBALANCE_SCROLL_NUDGE_SEEN_KEY) === "1") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const el = tableScrollRef.current;
    if (!el) return;

    let backTimer: number | null = null;
    const raf = window.requestAnimationFrame(() => {
      const hasHorizontalOverflow = el.scrollWidth > el.clientWidth + 8;
      if (!hasHorizontalOverflow) return;

      const nudgeDistance = Math.min(64, Math.max(24, Math.round(el.clientWidth * 0.2)));
      const startLeft = el.scrollLeft;
      el.scrollTo({ left: startLeft + nudgeDistance, behavior: "smooth" });
      backTimer = window.setTimeout(() => {
        el.scrollTo({ left: startLeft, behavior: "smooth" });
      }, 700);
      window.localStorage.setItem(REBALANCE_SCROLL_NUDGE_SEEN_KEY, "1");
    });

    return () => {
      window.cancelAnimationFrame(raf);
      if (backTimer !== null) window.clearTimeout(backTimer);
    };
  }, [rows.length]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const el = tableScrollRef.current;
    if (!el) return;

    let rafId = 0;
    const updateCue = () => {
      const hasOverflow = el.scrollWidth > el.clientWidth + 8;
      if (!hasOverflow) {
        setScrollCue((prev) => (prev.left || prev.right ? { left: false, right: false } : prev));
        return;
      }
      const left = el.scrollLeft > 4;
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
      setScrollCue((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
    };

    const handleScrollOrResize = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(updateCue);
    };

    updateCue();
    el.addEventListener("scroll", handleScrollOrResize, { passive: true });
    window.addEventListener("resize", handleScrollOrResize);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      el.removeEventListener("scroll", handleScrollOrResize);
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [rows.length]);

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

  const hasNegative = rows.some((r) => r.targetCents < 0);
  const over80Crossed = available > 0 && rows.some((r) => r.targetCents > maxSingle);
  const sumMismatch = total !== available;
  const savingsCrossed = savingsTotal < savingsBefore || savingsTotal < savingsFloor;

  const errors: string[] = [];
  const warnings: string[] = [];
  if (hasNegative) errors.push("No category can be negative.");
  if (over80Crossed) warnings.push("A category exceeds 80% of available.");
  if (sumMismatch) warnings.push(`Totals differ from available ($${(available / 100).toFixed(2)}).`);
  if (savingsCrossed) warnings.push("Savings decreased and/or fell below the 20% floor.");

  const canSubmit = !hasNegative;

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

  const submitRebalance = async (
    sourceRows: Array<RebalanceCategory & { targetCents: number }>,
    opts?: { forceLowerSavings?: boolean; confirmOver80?: boolean }
  ) => {
    const payload = {
      targets: sourceRows.map((r) => ({ id: r.id, targetCents: r.targetCents })),
      forceLowerSavings: opts?.forceLowerSavings,
      confirmOver80: opts?.confirmOver80,
    };
    await rebalanceApi.submit(payload);
    push("ok", "Rebalance applied");
    setAdjustValue("");
    await qc.invalidateQueries({ queryKey: ["rebalance", "info"] });
    const refreshed = await refetch();
    if (refreshed.data?.categories) {
      setRows(refreshed.data.categories.map((c) => ({ ...c, targetCents: c.balanceCents })));
      setAdjustId(refreshed.data.categories[0]?.id ?? "");
    }
  };

  const submit = async () => {
    if (hasNegative) {
      push("err", "No category can be negative.");
      return;
    }

    if (over80Crossed || savingsCrossed || sumMismatch) {
      setConfirmOpen(true);
      return;
    }

    try {
      await submitRebalance(rows);
    } catch (err: any) {
      const msg = err?.body?.message || err?.message || "Rebalance failed";
      push("err", msg);
    }
  };

  const confirmAndApply = async () => {
    try {
      let targetRows = rows;
      if (sumMismatch) {
        const normalized = normalizeTargetsToAvailable(rows, available);
        if (!normalized) {
          push("err", "Could not auto-balance totals to available.");
          return;
        }
        targetRows = normalized;
        setRows(normalized);
      }
      await submitRebalance(targetRows, {
        forceLowerSavings: savingsCrossed,
        confirmOver80: over80Crossed,
      });
      setConfirmOpen(false);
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

      <div className="card glass p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 items-center">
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

        <div className="relative">
          <div
            ref={tableScrollRef}
            className="overflow-auto rounded-2xl border border-[--color-border]/50 bg-[--color-panel]"
          >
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
          {scrollCue.left && (
            <div
              className="pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-[--color-panel] to-transparent"
              aria-hidden="true"
            />
          )}
          {scrollCue.right && (
            <div
              className="pointer-events-none absolute inset-y-0 right-0 flex w-12 items-center justify-end bg-gradient-to-l from-[--color-panel] to-transparent pr-1"
              aria-hidden="true"
            >
              <span className="rounded border border-[--color-border] bg-[--color-bg]/80 px-1.5 py-0.5 text-[11px] font-semibold text-[--color-muted]">
                →
              </span>
            </div>
          )}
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
            setConfirmOpen(false);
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

      {confirmOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="card p-6 max-w-lg w-[92vw] space-y-4">
            <h3 className="text-lg font-semibold">Confirm safeguard overrides</h3>
            <p className="text-sm muted">
              You crossed one or more safeguards. Confirm to apply these changes.
            </p>
            <div className="text-sm space-y-1">
              {over80Crossed && <div>- A category exceeds 80% of available.</div>}
              {savingsCrossed && <div>- Savings decreased and/or is below 20% floor.</div>}
              {sumMismatch && (
                <div>- Totals do not match available; remaining difference will be auto-balanced.</div>
              )}
            </div>
            <div className="flex gap-3 justify-end">
              <button className="btn" onClick={() => setConfirmOpen(false)}>
                Cancel
              </button>
              <button className="btn primary" onClick={confirmAndApply}>
                Confirm and apply
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
