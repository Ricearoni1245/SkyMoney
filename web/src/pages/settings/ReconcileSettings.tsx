// web/src/pages/settings/ReconcileSettings.tsx
import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import CurrencyInput from "../../components/CurrencyInput";
import { Money } from "../../components/ui";
import { useToast } from "../../components/Toast";
import { useDashboard } from "../../hooks/useDashboard";
import { budgetApi } from "../../api/budget";

export default function ReconcileSettings() {
  const { data, isLoading, isError } = useDashboard();
  const { push } = useToast();
  const qc = useQueryClient();
  const [bankTotalCents, setBankTotalCents] = useState<number | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (bankTotalCents === null && data) {
      setBankTotalCents(data.totals.incomeCents);
    }
  }, [bankTotalCents, data]);

  const currentTotalCents = data?.totals.incomeCents ?? 0;
  const fixedFundedCents = useMemo(
    () => data?.fixedPlans.reduce((sum, plan) => sum + (plan.fundedCents || 0), 0) ?? 0,
    [data]
  );
  const deltaCents =
    bankTotalCents === null ? 0 : bankTotalCents - currentTotalCents;
  const belowFixed = bankTotalCents !== null && bankTotalCents < fixedFundedCents;
  const isNoChange = bankTotalCents !== null && deltaCents === 0;

  const onSubmit = async () => {
    if (bankTotalCents === null || belowFixed || isNoChange) return;
    setPending(true);
    try {
      const result = await budgetApi.reconcile({
        bankTotalCents,
      });
      if (result.deltaCents === 0) {
        push("ok", "No changes needed.");
      } else {
        const direction = result.deltaCents > 0 ? "Added" : "Removed";
        push(
          "ok",
          `${direction} $${Math.abs(result.deltaCents / 100).toFixed(
            2
          )} to match your bank balance.`
        );
      }
      await qc.invalidateQueries({ queryKey: ["dashboard"] });
    } catch (err: any) {
      push("err", err?.message ?? "Reconciliation failed");
    } finally {
      setPending(false);
    }
  };

  if (isLoading) {
    return <div className="muted">Loading…</div>;
  }
  if (isError || !data) {
    return <div className="muted">Unable to load reconciliation data.</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold">Balance Reconciliation</h2>
        <p className="text-sm muted">
          Enter the combined total of all your bank accounts (checking + savings).
          We’ll adjust your available budget to match without affecting fixed plans.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="card">
          <div className="text-xs muted">SkyMoney Total</div>
          <div className="mt-1 text-lg font-semibold">
            <Money cents={currentTotalCents} />
          </div>
        </div>
        <div className="card">
          <div className="text-xs muted">Available Budget</div>
          <div className="mt-1 text-lg font-semibold">
            <Money cents={data.totals.variableBalanceCents} />
          </div>
        </div>
        <div className="card">
          <div className="text-xs muted">Funded Fixed Total</div>
          <div className="mt-1 text-lg font-semibold">
            <Money cents={fixedFundedCents} />
          </div>
        </div>
      </div>

      <div className="card space-y-4">
        <label className="stack gap-1">
          <span className="text-sm font-medium">Your bank total</span>
          <CurrencyInput
            valueCents={bankTotalCents ?? 0}
            onChange={setBankTotalCents}
            placeholder="0.00"
          />
        </label>

        {belowFixed && (
          <div className="alert alert-error">
            Bank total can’t be lower than funded fixed expenses.
          </div>
        )}

        {!belowFixed && bankTotalCents !== null && (
          <div className="text-sm muted">
            {deltaCents > 0 && (
              <>This will add <strong>${(deltaCents / 100).toFixed(2)}</strong> to your available budget.</>
            )}
            {deltaCents < 0 && (
              <>This will remove <strong>${Math.abs(deltaCents / 100).toFixed(2)}</strong> from your available budget.</>
            )}
            {deltaCents === 0 && <>No adjustment needed.</>}
          </div>
        )}

        <div className="flex justify-end">
          <button
            className="btn primary"
            onClick={onSubmit}
            disabled={pending || belowFixed || isNoChange}
          >
            {pending ? "Applying..." : "Apply Adjustment"}
          </button>
        </div>
      </div>
    </div>
  );
}
