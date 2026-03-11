import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useDashboard } from "../hooks/useDashboard";
import { useCreateTransaction, useDeleteTransaction } from "../hooks/useTransactions";
import { useTransactionsQuery } from "../hooks/useTransactionsQuery";
import { Money } from "../components/ui";
import CurrencyInput from "../components/CurrencyInput";
import { useToast } from "../components/Toast";
import { getCurrentTimestamp, getBrowserTimezone, formatDateInTimezone } from "../utils/timezone";
import EarlyFundingModal from "../components/EarlyFundingModal";
import PaymentConfirmationModal from "../components/PaymentConfirmationModal";


type Kind = "variable_spend" | "fixed_payment";
type Errors = Partial<Record<"amount" | "kindSpecific", string>>;

const LS_KEY = "spend.lastKind";
const OTHER_CATEGORY_ID = "__other__";

function parseCurrencyToCents(value: string) {
  const cleaned = value.replace(/,/g, ".").replace(/[^0-9.]/g, "");
  const [whole, ...fractionParts] = cleaned.split(".");
  const fraction = fractionParts.join("");
  const normalized = fraction.length > 0 ? `${whole}.${fraction.slice(0, 2)}` : whole;
  const parsed = Number.parseFloat(normalized || "0");
  return Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
}

export default function SpendPage() {
  const dash = useDashboard();
  const createTx = useCreateTransaction();
  const deleteTx = useDeleteTransaction();
  const { push } = useToast();

  // ---- form state
  const [kind, setKind] = useState<Kind>(() => (localStorage.getItem(LS_KEY) as Kind) || "variable_spend");
  const [amountInput, setAmountInput] = useState<string>("");
  const amountCents = useMemo(() => parseCurrencyToCents(amountInput), [amountInput]);
  const [variableCategoryId, setVariableCategoryId] = useState<string>("");
  const [fixedPlanId, setFixedPlanId] = useState<string>("");
  const [note, setNote] = useState<string>("");
  const [showSavingsWarning, setShowSavingsWarning] = useState<boolean>(false);
  const [errors, setErrors] = useState<Errors>({});
  const [earlyFundingModal, setEarlyFundingModal] = useState<{
    planId: string;
    planName: string;
    nextDueDate?: string;
  } | null>(null);
  const [confirmationModal, setConfirmationModal] = useState<{
    message: string;
    payload: any;
  } | null>(null);
  const [overdraftConfirmation, setOverdraftConfirmation] = useState<{
    message: string;
    overdraftAmount: number;
    categoryName: string;
    payload: any;
  } | null>(null);
  const [showMoreRecent, setShowMoreRecent] = useState(false);

  // remember chosen kind
  useEffect(() => {
    localStorage.setItem(LS_KEY, kind);
  }, [kind]);

  // data
  const cats = dash.data?.variableCategories ?? [];
  const plans = dash.data?.fixedPlans ?? [];
  const planOptions = useMemo(() => plans.map(p => ({ id: p.id, name: p.name })), [plans]);
  const catOptions = useMemo(() => cats.map(c => ({ id: c.id, name: c.name, isSavings: c.isSavings })), [cats]);
  
  // Check if selected category is savings
  const selectedCategory = useMemo(() => 
    variableCategoryId === OTHER_CATEGORY_ID ? undefined : cats.find(c => c.id === variableCategoryId),
    [cats, variableCategoryId]
  );
  const isSpendingFromSavings = kind === "variable_spend" && selectedCategory?.isSavings;
  const isOtherSpend = kind === "variable_spend" && variableCategoryId === OTHER_CATEGORY_ID;

  // quick stats
  const remainingVariable = useMemo(() => {
    const categories = dash.data?.variableCategories ?? [];
    return categories.reduce((acc, c) => acc + (c.balanceCents ?? 0), 0);
  }, [dash.data?.variableCategories]);

  const budgetDenominator =
    (dash.data?.totals.variableBalanceCents ?? 0) +
    (dash.data?.totals.fixedRemainingCents ?? 0) ||
    1;
  const lowBalance =
    remainingVariable > 0 && remainingVariable / budgetDenominator < 0.1;
  const userTimezone = dash.data?.user?.timezone || getBrowserTimezone();
  const monthLabel = useMemo(
    () =>
      new Date().toLocaleString("en-US", {
        month: "long",
        year: "numeric",
        timeZone: userTimezone,
      }),
    [userTimezone]
  );

  const recentQuery = useTransactionsQuery({
    page: 1,
    limit: 10,
    sort: "date",
    direction: "desc",
  });
  const recentTransactions = useMemo(() => {
    const items = recentQuery.data?.items ?? [];
    const filtered = items.filter((t) => {
      if (kind === "variable_spend") return t.kind === "variable_spend";
      return t.kind === "fixed_payment" && !t.isAutoPayment;
    });
    const limitRecent = showMoreRecent ? 10 : 3;
    return filtered.slice(0, limitRecent);
  }, [recentQuery.data, showMoreRecent, kind]);

  // ---- validation
  function validate(): boolean {
    const next: Errors = {};
    if (!amountCents || amountCents <= 0) next.amount = "Enter an amount greater than $0.";
    if (kind === "variable_spend" && !variableCategoryId) next.kindSpecific = "Pick a category.";
    if (kind === "fixed_payment" && !fixedPlanId) next.kindSpecific = "Pick a plan.";
    
    // Enhanced validation for savings withdrawals
    if (isSpendingFromSavings) {
      if (!note || note.trim().length < 10) {
        next.kindSpecific = "Savings withdrawal requires detailed justification (min 10 characters).";
      }
    }
    
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  function onBlurField(key: keyof Errors) {
    return () => {
      // re-run partial validation
      const next = { ...errors };
      if (key === "amount") {
        if (!amountCents || amountCents <= 0) next.amount = "Enter an amount greater than $0.";
        else delete next.amount;
      }
      if (key === "kindSpecific") {
        if (kind === "variable_spend" && !variableCategoryId) next.kindSpecific = "Pick a category.";
        else if (kind === "fixed_payment" && !fixedPlanId) next.kindSpecific = "Pick a plan.";
        else delete next.kindSpecific;
      }
      setErrors(next);
    };
  }

  // ---- submit
  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!validate()) return;
    
    // Show confirmation dialog for savings withdrawals
    if (isSpendingFromSavings && !showSavingsWarning) {
      setShowSavingsWarning(true);
      return;
    }

    const payload: any = {
      kind,
      amountCents,
      occurredAtISO: getCurrentTimestamp(), // Use current time in UTC
      note: note.trim() || undefined,
      categoryId: kind === "variable_spend" && !isOtherSpend ? variableCategoryId : undefined,
      useAvailableBudget: isOtherSpend ? true : undefined,
      planId: kind === "fixed_payment" ? fixedPlanId : undefined,
    };

    createTx.mutate(payload, {
      onSuccess: (res: any) => {
        if (kind === "fixed_payment") {
          const planName = planOptions.find(p => p.id === fixedPlanId)?.name || "Bill";
          const nextISO: string | undefined = res?.nextDueOn;
          const nextLabel = nextISO ? formatDateInTimezone(nextISO, userTimezone) : undefined;
          const msg = nextLabel
            ? `Funded ${planName}. Fully funded. Next due: ${nextLabel}`
            : `Funded ${planName}.`;
          push("ok", msg);
          
          // Show early funding modal if this is a recurring bill
          if (nextISO) {
            setEarlyFundingModal({
              planId: fixedPlanId,
              planName,
              nextDueDate: nextISO,
            });
          }
        } else {
          push("ok", "Recorded spend.");
        }
        // soft reset for quick entry
        setAmountInput("");
        setNote("");
        if (kind === "variable_spend") setVariableCategoryId("");
        if (kind === "fixed_payment") setFixedPlanId("");
        setErrors({});
        setShowSavingsWarning(false);
        setOverdraftConfirmation(null);
      },
      onError: (err: any) => {
        // Check for overdraft confirmation requirement
        if (err?.code === "OVERDRAFT_CONFIRMATION") {
          setOverdraftConfirmation({
            message: err.message,
            overdraftAmount: err.overdraftAmount,
            categoryName: err.categoryName,
            payload: { ...payload, allowOverdraft: true },
          });
        } else if (err?.code === "CONFIRMATION_REQUIRED") {
          setConfirmationModal({
            message: err.message,
            payload: { ...payload, confirmVariableImpact: true },
          });
        } else {
          push("err", err?.message ?? "Failed to record.");
        }
      },
    });
  }
  
  function confirmOverdraft() {
    if (!overdraftConfirmation) return;
    createTx.mutate(overdraftConfirmation.payload, {
      onSuccess: () => {
        push("ok", `Recorded spend. ${overdraftConfirmation.categoryName} is now in overdraft.`);
        setAmountInput("");
        setNote("");
        setVariableCategoryId("");
        setErrors({});
        setOverdraftConfirmation(null);
      },
      onError: (err: any) => {
        push("err", err?.message ?? "Failed to record.");
        setOverdraftConfirmation(null);
      },
    });
  }
  
  function cancelOverdraft() {
    setOverdraftConfirmation(null);
  }
  
  function confirmSavingsWithdrawal() {
    setShowSavingsWarning(false);
    handleSubmit({ preventDefault: () => {} } as FormEvent);
  }
  
  function cancelSavingsWithdrawal() {
    setShowSavingsWarning(false);
  }

  // ---- UI
  return (
    <div className="space-y-8 fade-in">
      {/* Header */}
      <header className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <h1 className="text-xl font-bold">Record Spend</h1>
        <span className="badge sm:ml-auto">{monthLabel}</span>
      </header>

      {/* Summary cards */}
      <section className="grid md:grid-cols-3 gap-4">
        <InfoCard label="Variable budget remaining" value={<Money cents={remainingVariable} />} helper={lowBalance ? "Heads up: under 10% remaining." : undefined} />
        <InfoCard label="Fixed expenses" value={`${plans.length}`} helper="Active expenses you can pay into." />
        <InfoCard label="Expenses" value={`${cats.length}`} helper="Available expense categories." />
      </section>

      {/* Recent activity */}
      <section className="rounded-xl border bg-[--color-panel] p-4 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-3">
          <div>
            <h2 className="text-sm font-semibold">Recent activity</h2>
            <div className="text-xs muted">Quick undo for your latest transactions.</div>
          </div>
          {(recentQuery.data?.items?.length ?? 0) > 3 && (
            <button
              className="btn w-full sm:w-auto"
              type="button"
              onClick={() => setShowMoreRecent((prev) => !prev)}
            >
              {showMoreRecent ? "Show 3" : "Show 10"}
            </button>
          )}
        </div>
        {recentQuery.isLoading ? (
          <div className="muted text-sm">Loading recent transactions…</div>
        ) : recentTransactions.length === 0 ? (
          <div className="muted text-sm">No recent transactions yet.</div>
        ) : (
          <div className="stack gap-2">
            {recentTransactions.map((t) => (
              <div key={t.id} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-xl border px-3 py-2">
                <div className="stack">
                  <span className="font-semibold">
                    {t.categoryName ?? t.planName ?? t.note ?? "–"}
                  </span>
                  <span className="text-xs muted">
                    {t.kind === "variable_spend" ? "Variable spend" : "Fixed payment"} ·{" "}
                    {formatDateInTimezone(t.occurredAt, userTimezone)}
                  </span>
                </div>
                <div className="row items-center gap-3 sm:ml-auto">
                  <Money cents={t.amountCents} />
                  <button
                    className="btn"
                    type="button"
                    onClick={async () => {
                      try {
                        await deleteTx.mutateAsync(t.id);
                        push("ok", "Transaction undone.");
                      } catch (err: any) {
                        push("err", err?.message ?? "Failed to undo transaction.");
                      }
                    }}
                  >
                    Undo
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Form */}
      <form onSubmit={handleSubmit} className="card stack" noValidate>
        {/* Kind toggle */}
        <div className="flex flex-col gap-2 sm:flex-row" role="tablist" aria-label="Transaction type">
          <Toggle
            pressed={kind === "variable_spend"}
            onClick={() => { setKind("variable_spend"); setFixedPlanId(""); setErrors(e => ({ ...e, kindSpecific: undefined })); }}
          >
            Variable Spend
          </Toggle>
          <Toggle
            pressed={kind === "fixed_payment"}
            onClick={() => { setKind("fixed_payment"); setVariableCategoryId(""); setErrors(e => ({ ...e, kindSpecific: undefined })); }}
          >
            Fixed Payment
          </Toggle>
        </div>

        {/* Amount */}
        <label className="stack">
          <span className="muted text-sm">Amount</span>
          <CurrencyInput
            className={"input" + (errors.amount ? " border-[--color-ink]" : "")}
            value={amountInput}
            onValue={setAmountInput}
            onBlur={onBlurField("amount")}
            autoFocus
          />
          {errors.amount && <div className="toast-err mt-2">{errors.amount}</div>}
        </label>



        {/* Kind-specific inputs */}
        {kind === "variable_spend" ? (
        <label className="stack">
            <span className="muted text-sm">Category</span>
            <select
              className="input"
              value={variableCategoryId}
              onChange={(e) => setVariableCategoryId(e.target.value)}
              onBlur={onBlurField("kindSpecific")}
            >
              <option value="">Select a category…</option>
              <option value={OTHER_CATEGORY_ID}>Other (use available budget)</option>
              {catOptions.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            {errors.kindSpecific && <div className="toast-err mt-2">{errors.kindSpecific}</div>}
          </label>
        ) : (
          <label className="stack">
            <span className="muted text-sm">Fixed expense</span>
            <select
              className="input"
              value={fixedPlanId}
              onChange={(e) => setFixedPlanId(e.target.value)}
              onBlur={onBlurField("kindSpecific")}
            >
              <option value="">Select a plan…</option>
              {planOptions.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            {errors.kindSpecific && <div className="toast-err mt-2">{errors.kindSpecific}</div>}
          </label>
        )}

        {/* Optional note */}
        <label className="stack">
          <span className="muted text-sm">
            Note {isSpendingFromSavings ? "(required for savings withdrawal)" : "(optional)"}
          </span>
          <input
            className={`input ${isSpendingFromSavings ? 'border-warning' : ''}`}
            placeholder={isSpendingFromSavings ? "Detailed reason for savings withdrawal..." : "e.g., Grocery run at Market St."}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          {isSpendingFromSavings && (
            <div className="text-xs text-warning mt-1">
              Withdrawing from savings - please explain why this is necessary
            </div>
          )}
        </label>



        {/* Actions */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center mt-3">
          <span />
          <button type="submit" className="btn sm:ml-auto" disabled={createTx.isPending}>
            {createTx.isPending ? "Saving…" : kind === "variable_spend" ? "Add Spend" : "Add Payment"}
          </button>
        </div>
      </form>
      
      {/* Savings Withdrawal Warning Dialog */}
      {showSavingsWarning && (
        <div className="fixed inset-0 bg-color-bg/80 backdrop-blur-sm flex items-center justify-center z-50">
          <div className="bg-[--color-bg] border-2 border-[var(--color-warning-border)] rounded-xl p-6 max-w-md mx-4 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3 text-warning">
              <span className="text-2xl">!</span>
              <h3 className="font-semibold text-lg">Savings Withdrawal Warning</h3>
            </div>
            
            <div className="space-y-2 text-sm">
              <p className="text-color-text">You're about to withdraw <strong><Money cents={amountCents} /></strong> from your <strong>{selectedCategory?.name}</strong> savings.</p>
              <p className="text-warning-light">Reason: "{note}"</p>
              <p className="text-muted">This will reduce your savings progress. Are you sure this is necessary?</p>
            </div>
            
            <div className="flex gap-3 pt-2">
              <button 
                type="button" 
                onClick={cancelSavingsWithdrawal}
                className="btn flex-1 bg-gray-600 hover:bg-gray-500"
              >
                Cancel
              </button>
              <button 
                type="button" 
                onClick={confirmSavingsWithdrawal}
                className="btn flex-1 bg-warning-solid hover:bg-warning-hover text-white"
              >
                Confirm Withdrawal
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Overdraft Confirmation Modal */}
      {overdraftConfirmation && (
        <div className="fixed inset-0 bg-[color:var(--color-bg)]/80 backdrop-blur-sm flex items-center justify-center z-50">
          <div className="bg-[--color-bg] border-2 border-yellow-500 rounded-xl p-6 max-w-md mx-4 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3 text-yellow-400">
              <span className="text-2xl">!</span>
              <h3 className="font-semibold text-lg">Overdraft Warning</h3>
            </div>
            
            <div className="space-y-2 text-sm">
              <p>{overdraftConfirmation.message}</p>
              <div className="p-3 bg-yellow-500/10 rounded-lg border border-yellow-500/30">
                <div className="text-yellow-300 font-medium">
                  {overdraftConfirmation.categoryName} will go negative by <Money cents={overdraftConfirmation.overdraftAmount} />
                </div>
                <div className="text-xs muted mt-1">
                  This deficit will be automatically recovered from your next income.
                </div>
              </div>
            </div>
            
            <div className="flex gap-3 pt-2">
              <button 
                type="button" 
                onClick={cancelOverdraft}
                className="btn flex-1 bg-gray-600 hover:bg-gray-500"
              >
                Cancel
              </button>
              <button 
                type="button" 
                onClick={confirmOverdraft}
                className="btn flex-1 bg-yellow-600 hover:bg-yellow-500"
              >
                Allow Overdraft
              </button>
            </div>
          </div>
        </div>
      )}
      
      {/* Early Funding Modal */}
      {earlyFundingModal && (
        <EarlyFundingModal
          planId={earlyFundingModal.planId}
          planName={earlyFundingModal.planName}
          nextDueDate={earlyFundingModal.nextDueDate}
          timezone={userTimezone}
          onClose={() => setEarlyFundingModal(null)}
        />
      )}

      {confirmationModal && (
        <PaymentConfirmationModal
          message={confirmationModal.message}
          onConfirm={() => {
            createTx.mutate(confirmationModal.payload, {
              onSuccess: (res: any) => {
                if (kind === "fixed_payment") {
                  const planName = planOptions.find(p => p.id === fixedPlanId)?.name || "Bill";
                  const nextISO: string | undefined = res?.nextDueOn;
                  const nextLabel = nextISO ? formatDateInTimezone(nextISO, userTimezone) : undefined;
                  const msg = nextLabel
                    ? `Paid ${planName}. Next due: ${nextLabel}`
                    : `Paid ${planName}.`;
                  push("ok", msg);
                  
                  if (nextISO) {
                    setEarlyFundingModal({
                      planId: fixedPlanId,
                      planName,
                      nextDueDate: nextISO,
                    });
                  }
                } else {
                  push("ok", "Recorded spend.");
                }
                setAmountInput("");
                setNote("");
                if (kind === "variable_spend") setVariableCategoryId("");
                if (kind === "fixed_payment") setFixedPlanId("");
                setErrors({});
                setShowSavingsWarning(false);
                setConfirmationModal(null);
              },
              onError: (err: any) => {
                push("err", err?.message ?? "Failed to record.");
                setConfirmationModal(null);
              },
            });
          }}
          onCancel={() => setConfirmationModal(null)}
        />
      )}
    </div>
  );
}

function Toggle({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={"nav-link " + (pressed ? "nav-link-active" : "")}
    >
      {children}
    </button>
  );
}

function InfoCard({ label, value, helper }: { label: string; value: React.ReactNode; helper?: string }) {
  return (
    <div className="rounded-xl border bg-[--color-panel] p-4 shadow-sm">
      <div className="text-xs uppercase tracking-wide muted">{label}</div>
      <div className="text-2xl font-semibold mt-1">{value}</div>
      {helper && <div className="text-xs muted mt-1">{helper}</div>}
    </div>
  );
}
