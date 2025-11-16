import { useMemo, useState, type FormEvent, type ChangeEvent } from "react";
import { useDashboard } from "../hooks/useDashboard";
import { useCreateTransaction } from "../hooks/useTransactions";
import { Money, Field, Button } from "../components/ui";
import CurrencyInput from "../components/CurrencyInput";
import { useToast } from "../components/Toast";
import { nowLocalISOStringMinute } from "../utils/format";

type Kind = "variable_spend" | "fixed_payment";

function dollarsToCents(input: string): number {
  const n = Number.parseFloat(input || "0");
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

export default function SpendPage() {
  const dash = useDashboard();
  const m = useCreateTransaction();
  const { push } = useToast();

  const [kind, setKind] = useState<Kind>("variable_spend");
  const [amountStr, setAmountStr] = useState("");
  const [occurredAt, setOccurredAt] = useState(nowLocalISOStringMinute());
  const [variableCategoryId, setVariableCategoryId] = useState<string>("");
  const [fixedPlanId, setFixedPlanId] = useState<string>("");

  const amountCents = dollarsToCents(amountStr);

  // Optional UX lock: block variable spend if chosen category has 0 balance.
  const selectedCategory = useMemo(() => {
    if (!dash.data) return null;
    return dash.data.variableCategories.find(c => String(c.id) === variableCategoryId) ?? null;
  }, [dash.data, variableCategoryId]);

  const disableIfZeroBalance = true; // flip to false to allow negatives
  const categoryBlocked =
    kind === "variable_spend" &&
    !!selectedCategory &&
    disableIfZeroBalance &&
    (selectedCategory.balanceCents ?? 0) <= 0;

  const canSubmit = useMemo(() => {
    if (!dash.data) return false;
    if (amountCents <= 0) return false;
    if (kind === "variable_spend") return !!variableCategoryId && !categoryBlocked;
    return !!fixedPlanId; // fixed_payment
  }, [dash.data, amountCents, kind, variableCategoryId, fixedPlanId, categoryBlocked]);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    const payload = {
      kind,
      amountCents,
      occurredAtISO: new Date(occurredAt).toISOString(),
      variableCategoryId: kind === "variable_spend" ? Number(variableCategoryId) : undefined,
      fixedPlanId: kind === "fixed_payment" ? Number(fixedPlanId) : undefined,
    } as any;

    m.mutate(payload, {
      onSuccess: () => {
        push("ok", kind === "variable_spend" ? "Recorded spend." : "Recorded payment.");
        setAmountStr("");
        // Keep date defaulting to “now” for quick entry
        setOccurredAt(nowLocalISOStringMinute());
      },
      onError: (err: any) => push("err", err?.message ?? "Failed to record"),
    });
  };

  const cats = dash.data?.variableCategories ?? [];
  const plans = dash.data?.fixedPlans ?? [];

  return (
    <div className="grid gap-4 max-w-xl">
      <form onSubmit={onSubmit} className="card stack">
        <h2 className="section-title">Spend / Pay</h2>

        {/* Kind toggle */}
        <div className="row gap-2">
          <label className="row">
            <input
              type="radio"
              checked={kind === "variable_spend"}
              onChange={() => setKind("variable_spend")}
            />
            <span className="text-sm">Variable Spend</span>
          </label>
          <label className="row">
            <input
              type="radio"
              checked={kind === "fixed_payment"}
              onChange={() => setKind("fixed_payment")}
            />
            <span className="text-sm">Fixed Payment</span>
          </label>
        </div>

        {/* Pick target */}
        {kind === "variable_spend" ? (
          <Field label="Category">
            <select
              className="input"
              value={variableCategoryId}
              onChange={(e: ChangeEvent<HTMLSelectElement>) => setVariableCategoryId(e.target.value)}
            >
              <option value="">Select a category…</option>
              {cats
                .slice()
                .sort((a, b) => (a.priority - b.priority) || a.name.localeCompare(b.name))
                .map(c => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name} — <Money cents={c.balanceCents} />
                  </option>
                ))}
            </select>
          </Field>
        ) : (
          <Field label="Fixed Plan">
            <select
              className="input"
              value={fixedPlanId}
              onChange={(e: ChangeEvent<HTMLSelectElement>) => setFixedPlanId(e.target.value)}
            >
              <option value="">Select a plan…</option>
              {plans
                .slice()
                .sort((a, b) => (a.priority - b.priority) || (new Date(a.dueOn).getTime() - new Date(b.dueOn).getTime()))
                .map(p => (
                  <option key={p.id} value={String(p.id)}>
                    {p.name} — Funded <Money cents={p.fundedCents} /> / <Money cents={p.totalCents} />
                  </option>
                ))}
            </select>
          </Field>
        )}

        {/* Amount + Date */}
        <Field label="Amount (USD)">
          <CurrencyInput value={amountStr} onValue={setAmountStr} />
        </Field>
        <Field label="When">
          <input
            className="input"
            type="datetime-local"
            value={occurredAt}
            onChange={(e) => setOccurredAt(e.target.value)}
          />
        </Field>

        {/* Guard + submit */}
        {categoryBlocked && (
          <div className="toast-err">
            Selected category has no available balance. Add income or pick another category.
          </div>
        )}

        <Button disabled={m.isPending || !canSubmit}>
          {m.isPending ? "Saving…" : "Submit"}
        </Button>

        {m.error && <div className="toast-err">⚠️ {(m.error as any).message}</div>}
      </form>
    </div>
  );
}