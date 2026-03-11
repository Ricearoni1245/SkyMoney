import { useMemo, useState, type FormEvent } from "react";
import CurrencyInput from "../components/CurrencyInput";
import { useDashboard } from "../hooks/useDashboard";
import { computeNeedsFixedFunding } from "../utils/funding";
import { useCreateIncome, type AllocationOverrideInput, type CreateIncomeInput } from "../hooks/useIncome";
import { useToast } from "../components/Toast";
import EarlyFundingModal from "../components/EarlyFundingModal";
import { dateStringToUTCMidnight, getBrowserTimezone, isoToDateString } from "../utils/timezone";

function fmt(cents: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

function parseCurrencyToCents(value: string) {
  const cleaned = value.replace(/,/g, ".").replace(/[^0-9.]/g, "");
  const [whole, ...fractionParts] = cleaned.split(".");
  const fraction = fractionParts.join("");
  const normalized = fraction.length > 0 ? `${whole}.${fraction.slice(0, 2)}` : whole;
  const parsed = Number.parseFloat(normalized || "0");
  return Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
}

function ManualRow({
  label,
  amountCents,
  onChange,
}: {
  label: string;
  amountCents: number;
  onChange: (cents: number) => void;
}) {
  return (
    <div className="row gap-2 p-2 rounded-xl border bg-[--color-panel] shadow-sm flex-col sm:flex-row sm:items-center">
      <span className="text-sm font-semibold">{label}</span>
      <CurrencyInput
        className="input ml-auto w-40"
        valueCents={amountCents}
        onChange={onChange}
      />
    </div>
  );
}

const DAY_MS = 86_400_000;

function allocateIrregularFixed(
  plans: Array<{
    id: string;
    name: string;
    totalCents?: number;
    fundedCents?: number;
    dueOn: string;
    priority: number;
  }>,
  fixedPool: number,
  now: Date,
  timezone: string
) {
  const userNowIso = dateStringToUTCMidnight(isoToDateString(now.toISOString(), timezone), timezone);
  const userNow = new Date(userNowIso);

  const planStates = plans.map((plan) => {
    const total = plan.totalCents ?? 0;
    const funded = plan.fundedCents ?? 0;
    const remainingCents = Math.max(0, total - funded);
    const dueIso = dateStringToUTCMidnight(isoToDateString(plan.dueOn, timezone), timezone);
    const dueDate = new Date(dueIso);
    const daysUntilDue = Math.max(0, Math.ceil((dueDate.getTime() - userNow.getTime()) / DAY_MS));
    const isCrisis = remainingCents > 0 && daysUntilDue <= 14;
    return { ...plan, remainingCents, daysUntilDue, isCrisis };
  });

  const fixedAlloc: Record<string, number> = {};
  const fixedNeed = planStates.reduce((sum, plan) => sum + plan.remainingCents, 0);
  let remainingPool = fixedPool;

  const crisisPlans = planStates
    .filter((p) => p.isCrisis && p.remainingCents > 0)
    .sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority;
      if (a.daysUntilDue !== b.daysUntilDue) return a.daysUntilDue - b.daysUntilDue;
      return a.name.localeCompare(b.name);
    });

  for (const plan of crisisPlans) {
    if (remainingPool <= 0) break;
    const allocation = Math.min(remainingPool, plan.remainingCents);
    if (allocation > 0) {
      fixedAlloc[plan.id] = allocation;
      remainingPool -= allocation;
      plan.remainingCents -= allocation;
    }
  }

  const regularPlans = planStates.filter((p) => !p.isCrisis && p.remainingCents > 0);
  const totalRegularNeeded = regularPlans.reduce((sum, p) => sum + p.remainingCents, 0);

  if (remainingPool > 0 && totalRegularNeeded > 0) {
    for (const plan of regularPlans) {
      const proportion = plan.remainingCents / totalRegularNeeded;
      const allocation = Math.floor(remainingPool * proportion);
      if (allocation > 0) {
        fixedAlloc[plan.id] = (fixedAlloc[plan.id] ?? 0) + allocation;
      }
    }
  }

  const allocatedTotal = Object.values(fixedAlloc).reduce((sum, val) => sum + val, 0);

  return { fixedAlloc, allocatedTotal, fixedNeed };
}



export default function IncomePage() {
  const { data: dashboard } = useDashboard();
  const toast = useToast();
  const userTimezone = dashboard?.user?.timezone || getBrowserTimezone();
  const debugNow = new URLSearchParams(window.location.search).get("debugNow");
  const debugNowISO = debugNow ? dateStringToUTCMidnight(debugNow, userTimezone) : null;
  const debugNowDate = debugNowISO ? new Date(debugNowISO) : null;
  const [amountInput, setAmountInput] = useState("");
  const amountCents = useMemo(() => parseCurrencyToCents(amountInput), [amountInput]);
  const [notes, setNotes] = useState("");
  const [manualMode, setManualMode] = useState(false);
  const [manualFixed, setManualFixed] = useState<Record<string, number>>({});
  const [manualVariable, setManualVariable] = useState<Record<string, number>>({});
  const [earlyFundingModals, setEarlyFundingModals] = useState<Array<{
    planId: string;
    planName: string;
    nextDueDate: string;
  }>>([]);

  const allocation = useMemo(() => {
    if (!dashboard || amountCents <= 0) return null;
    const fixedPlans = dashboard.fixedPlans ?? [];
    const variableCats = dashboard.variableCategories ?? [];
    if (fixedPlans.length === 0 && variableCats.length === 0) return null;

    const fixedAlloc: Record<string, number> = {};
    const varAlloc: Record<string, number> = {};
    const isIrregular = dashboard?.user?.incomeType === "irregular";
    const fixedExpensePercentage = dashboard?.user?.fixedExpensePercentage ?? 40;
    const eligibleFixedPlans = fixedPlans.filter((plan) => plan.autoPayEnabled);

    let remainingAmount = amountCents;
    let shouldFundFixed = false;
    let fixedNeed = 0;

    if (isIrregular) {
      const fixedPool = Math.floor((amountCents * fixedExpensePercentage) / 100);
      const rawFixedNeed = eligibleFixedPlans.reduce((sum, plan) => {
        const total = plan.totalCents ?? 0;
        const funded = plan.fundedCents ?? 0;
        return sum + Math.max(total - funded, 0);
      }, 0);
      const fixedAllocationPool = Math.min(fixedPool, rawFixedNeed);
      const irregularFunding = allocateIrregularFixed(
        eligibleFixedPlans,
        fixedAllocationPool,
        debugNowDate ?? new Date(),
        userTimezone
      );
      fixedNeed = rawFixedNeed;
      if (fixedAllocationPool > 0 && rawFixedNeed > 0) {
        Object.assign(fixedAlloc, irregularFunding.fixedAlloc);
        remainingAmount = Math.max(0, amountCents - fixedAllocationPool);
        shouldFundFixed = true;
      }
    } else {
      // Use client-side smart fixed funding detection (preferred)
      shouldFundFixed = computeNeedsFixedFunding(
        dashboard?.user?.incomeType ?? "regular",
        dashboard?.user?.incomeFrequency ?? "biweekly",
        fixedPlans,
        debugNowDate ?? new Date(),
        dashboard?.crisis?.active ?? false,
        100
      );
      fixedNeed = shouldFundFixed
        ? eligibleFixedPlans.reduce((sum, plan) => {
            const total = plan.totalCents ?? 0;
            const funded = plan.fundedCents ?? 0;
            return sum + Math.max(total - funded, 0);
          }, 0)
        : 0;
    }

    // Calculate fixed plan allocation only if needed (regular income path)
    if (!isIrregular && shouldFundFixed) {
      // STEP 1: Pay overdue bills first (oldest first)
      const overduePlans = fixedPlans
        .filter(p => (p as any).isOverdue && ((p as any).overdueAmount ?? 0) > 0)
        .sort((a, b) => {
          const aTime = (a as any).overdueSince ? new Date((a as any).overdueSince).getTime() : 0;
          const bTime = (b as any).overdueSince ? new Date((b as any).overdueSince).getTime() : 0;
          return aTime - bTime; // oldest first
        });

      overduePlans.forEach((plan) => {
        if (remainingAmount <= 0) return;
        const overdueAmount = (plan as any).overdueAmount ?? 0;
        const payment = Math.min(overdueAmount, remainingAmount);
        if (payment > 0) {
          fixedAlloc[plan.id] = payment;
          remainingAmount -= payment;
        }
      });

      // STEP 2: Allocate remaining to non-overdue plans (proportional)
      if (remainingAmount > 0) {
        const nonOverduePlans = eligibleFixedPlans.filter(
          (p) => !(p as any).isOverdue || ((p as any).overdueAmount ?? 0) === 0
        );
        const fixedNeed = nonOverduePlans.reduce((sum, plan) => {
          const total = plan.totalCents ?? 0;
          const funded = plan.fundedCents ?? 0;
          const alreadyAllocated = fixedAlloc[plan.id] ?? 0;
          return sum + Math.max(total - funded - alreadyAllocated, 0);
        }, 0);

        if (fixedNeed > 0) {
          nonOverduePlans.forEach((plan) => {
            const total = plan.totalCents ?? 0;
            const funded = plan.fundedCents ?? 0;
            const alreadyAllocated = fixedAlloc[plan.id] ?? 0;
            const need = Math.max(total - funded - alreadyAllocated, 0);
            const allocation = Math.floor((need / fixedNeed) * remainingAmount);
            fixedAlloc[plan.id] = (fixedAlloc[plan.id] ?? 0) + Math.min(allocation, need);
            remainingAmount -= Math.min(allocation, need);
          });
        }
      }
    }

    // Smart variable allocation with deficit recovery
    const totalPercent = variableCats.reduce((sum, cat) => sum + (cat.percent || 0), 0);
    
    if (totalPercent > 0 && remainingAmount > 0) {
      // Step 1: Handle negative balances first
      let poolAfterDeficits = remainingAmount;
      
      variableCats.forEach((cat) => {
        const currentBalance = cat.balanceCents ?? 0;
        if (currentBalance < 0 && poolAfterDeficits > 0) {
          const deficitAmount = Math.min(Math.abs(currentBalance), poolAfterDeficits);
          varAlloc[cat.id] = (varAlloc[cat.id] || 0) + deficitAmount;
          poolAfterDeficits -= deficitAmount;
        }
      });
      
      // Step 2: Distribute remaining by percentages
      if (poolAfterDeficits > 0) {
        variableCats.forEach((cat) => {
          const percentageAmount = Math.floor(((cat.percent || 0) / totalPercent) * poolAfterDeficits);
          varAlloc[cat.id] = (varAlloc[cat.id] || 0) + percentageAmount;
        });
      }
    }

    return { 
      fixedAlloc, 
      varAlloc, 
      shouldFundFixed,
      fixedNeed
    };
  }, [dashboard, amountCents]);

  const manualTotal = useMemo(() => {
    const sumFixed = Object.values(manualFixed).reduce((a, b) => a + b, 0);
    const sumVar = Object.values(manualVariable).reduce((a, b) => a + b, 0);
    return sumFixed + sumVar;
  }, [manualFixed, manualVariable]);

  const manualOver = manualTotal > amountCents;

  const createIncome = useCreateIncome();

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (amountCents <= 0) {
      toast.push("err", "Enter an amount before recording income.");
      return;
    }
    if (manualMode && manualOver) {
      toast.push("err", "Total exceeds deposit amount.");
      return;
    }

    const payload: CreateIncomeInput = {
      amountCents,
    };
    if (debugNowISO) {
      payload.occurredAtISO = debugNowISO;
    }

    const trimmedNote = notes.trim();
    if (trimmedNote) {
      payload.note = trimmedNote;
    }

    if (manualMode) {
      const overrides: AllocationOverrideInput[] = [];
      Object.entries(manualFixed).forEach(([id, cents]) => {
        if (cents > 0) overrides.push({ type: "fixed", id, amountCents: cents });
      });
      Object.entries(manualVariable).forEach(([id, cents]) => {
        if (cents > 0) overrides.push({ type: "variable", id, amountCents: cents });
      });
      if (overrides.length > 0) {
        payload.overrides = overrides;
      }
    }

    createIncome.mutate(payload, {
      onSuccess: (result: any) => {
        // Check if overdue bills were paid first
        if (result?.overduePaid?.totalAmount > 0) {
          const totalPaid = fmt(result.overduePaid.totalAmount);
          const plans = result.overduePaid.plans;
          
          if (plans.length === 1) {
            // Single overdue bill
            toast.push("ok", `Paid ${fmt(plans[0].amountPaid)} to overdue bill: ${plans[0].name}`);
          } else {
            // Multiple overdue bills - show priority order
            const plansList = plans
              .map((p: any) => `${p.name} (${fmt(p.amountPaid)})`)
              .join(", ");
            toast.push("ok", `Paid ${totalPaid} to ${plans.length} overdue bills (oldest first): ${plansList}`);
          }
        } else {
          toast.push("ok", "Income recorded.");
        }
        
        // Check if any bills were fully funded
        if (result?.fullyFundedPlans && result.fullyFundedPlans.length > 0) {
          const modals = result.fullyFundedPlans.map((plan: any) => ({
            planId: plan.id,
            planName: plan.name,
            nextDueDate: plan.dueOn,
          }));
          setEarlyFundingModals(modals);
        }
        
        setAmountInput("");
        setManualMode(false);
        setManualFixed({});
        setManualVariable({});
        setNotes("");
      },
      onError: (err: any) => toast.push("err", err?.message ?? "Failed."),
    });
  };

  if (!dashboard) {
    return <div className="muted p-4">Loading…</div>;
  }

  const fixed = dashboard.fixedPlans ?? [];
  const variable = dashboard.variableCategories ?? [];
  const isIrregularUser = dashboard?.user?.incomeType === "irregular";
  const autoFundFixed = isIrregularUser ? fixed.filter((plan) => plan.autoPayEnabled) : fixed;
  const pageTimezone = dashboard?.user?.timezone || getBrowserTimezone();
  const monthLabel = new Date().toLocaleString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: pageTimezone,
  });

  return (
    <div className="space-y-8 fade-in">
      <header className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <h1 className="text-xl font-bold">Record Income</h1>
        <span className="badge sm:ml-auto">{monthLabel}</span>
      </header>

      <form className="card stack pb-28 relative" onSubmit={handleSubmit} noValidate>
        <section className="stack">
          <label className="stack">
            <span className="muted text-sm">Amount</span>
            <CurrencyInput
              className="input"
              value={amountInput}
              onValue={setAmountInput}
            />
          </label>

          {/* Date field removed: income uses current time automatically */}

          <label className="stack">
            <span className="muted text-sm">Note (optional)</span>
            <input
              className="input"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Paycheck"
            />
          </label>
        </section>

        {amountCents > 0 && allocation && !manualMode && (
          <section className="mt-4 stack">
            <h2 className="section-title">Automatic Allocation</h2>
            
            {allocation.shouldFundFixed && allocation.fixedNeed > 0 && (
              <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 mb-3">
                <div className="flex flex-col gap-1 sm:flex-row sm:items-center text-sm">
                  <span className="font-semibold text-blue-800 dark:text-blue-200">
                    {fmt(Object.values(allocation.fixedAlloc).reduce((sum, val) => sum + val, 0))} will go to fixed expenses
                  </span>
                  <span className="sm:ml-auto font-semibold text-blue-800 dark:text-blue-200">
                    {fmt(amountCents - Object.values(allocation.fixedAlloc).reduce((sum, val) => sum + val, 0))} remains for categories
                  </span>
                </div>
              </div>
            )}
            
            {allocation.shouldFundFixed && allocation.fixedNeed > 0 && (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-800">
                <div className="flex items-start gap-3">
                  <span className="text-xl font-bold flex-shrink-0">!</span>
                  <div className="stack gap-1 min-w-0">
                    <span className="font-semibold">Fixed Expenses Need Funding</span>
                    <span className="text-sm">
                      {dashboard?.crisis?.active ? "Crisis mode - prioritizing fixed expenses" :
                       dashboard?.user?.incomeType === "irregular" ? "Irregular income - funding available plans" :
                       "Behind schedule - catching up on fixed plans"}
                    </span>
                  </div>
                </div>
              </div>
            )}
            
            {allocation.shouldFundFixed && (
              <div className="stack">
                <h3 className="text-sm muted">Fixed Expenses (deducted from income)</h3>
                {autoFundFixed.map((plan) => {
                  const currentFunded = plan.fundedCents ?? 0;
                  const newAllocation = allocation.fixedAlloc[plan.id] ?? 0;
                  const newFunded = currentFunded + newAllocation;
                  const total = plan.totalCents ?? 0;
                  return (
                    <div key={plan.id} className="stack gap-1 p-3 rounded-xl border bg-[--color-panel]">
                      <div className="flex flex-col gap-1 sm:flex-row sm:items-center">
                        <span className="font-semibold">{plan.name}</span>
                        <span className="sm:ml-auto font-mono font-bold text-blue-600 dark:text-blue-400">
                          +{fmt(newAllocation)}
                        </span>
                      </div>
                      <div className="flex flex-col gap-1 sm:flex-row sm:items-center text-xs muted">
                        <span>Funded: {fmt(currentFunded)} / {fmt(total)}</span>
                        <span className="sm:ml-auto">New: <span className="font-semibold text-[--color-ink]">{fmt(newFunded)} / {fmt(total)}</span></span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="stack mt-3">
              <h3 className="text-sm muted">Variable Categories</h3>
              {variable.map((cat) => {
                const currentBalance = cat.balanceCents ?? 0;
                const newAllocation = allocation.varAlloc[cat.id] ?? 0;
                const newTotal = currentBalance + newAllocation;
                return (
                  <div key={cat.id} className="stack gap-1 p-3 rounded-xl border bg-[--color-panel]">
                    <div className="flex flex-col gap-1 sm:flex-row sm:items-center">
                      <span className="font-semibold">{cat.name}</span>
                      <span className="sm:ml-auto font-mono font-bold text-green-600 dark:text-green-400">
                        +{fmt(newAllocation)}
                      </span>
                    </div>
                    <div className="flex flex-col gap-1 sm:flex-row sm:items-center text-xs muted">
                      <span>Current: {fmt(currentBalance)}</span>
                      <span className="sm:ml-auto">New Total: <span className="font-semibold text-[--color-ink]">{fmt(newTotal)}</span></span>
                    </div>
                  </div>
                );
              })}
            </div>

       
          </section>
        )}

        {manualMode && (
          <section className="stack mt-4">
            <h2 className="section-title">Manual Allocation</h2>
            <div className="stack">
              <h3 className="text-sm muted">Fixed Expenses</h3>
              {fixed.map((plan) => (
                <ManualRow
                  key={plan.id}
                  label={plan.name}
                  amountCents={manualFixed[plan.id] ?? 0}
                  onChange={(cents) =>
                    setManualFixed((prev) => ({
                      ...prev,
                      [plan.id]: cents,
                    }))
                  }
                />
              ))}
            </div>

            <div className="stack mt-3">
              <h3 className="text-sm muted">Expenses</h3>
              {variable.map((cat) => (
                <ManualRow
                  key={cat.id}
                  label={cat.name}
                  amountCents={manualVariable[cat.id] ?? 0}
                  onChange={(cents) =>
                    setManualVariable((prev) => ({
                      ...prev,
                      [cat.id]: cents,
                    }))
                  }
                />
              ))}
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center mt-3">
              <span className="badge">Total Allocated</span>
              <span
                className={
                  "sm:ml-auto font-semibold " + (manualOver ? "text-red-400" : "")
                }
              >
                {fmt(manualTotal)} / {fmt(amountCents)}
              </span>
            </div>
          </section>
        )}

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center p-4 bg-[--color-bg] border-t relative bottom-0 left-0 right-0 rounded-b-xl">
          {manualMode && (
            <button
              type="button"
              className="btn w-full sm:w-auto"
              onClick={() => setManualMode(false)}
            >
              Back to Auto
            </button>
          )}
          {!manualMode && allocation && (
            <button
              type="button"
              className="btn w-full sm:w-auto"
              onClick={() => {
                if (!allocation) return;
                setManualFixed({ ...allocation.fixedAlloc });
                setManualVariable({ ...allocation.varAlloc });
                setManualMode(true);
              }}
            >
              Customize Allocation
            </button>
          )}
          <button
            type="submit"
            disabled={createIncome.isPending}
            className="btn w-full sm:w-auto sm:ml-auto"
          >
            {createIncome.isPending ? "Saving…" : "Record Income"}
          </button>
        </div>
      </form>

      <section className="stack">
        <h2 className="section-title">History</h2>
        {/* History content can live here when ready */}
      </section>

      {earlyFundingModals.map((modal) => (
        <EarlyFundingModal
          key={modal.planId}
          planId={modal.planId}
          planName={modal.planName}
          nextDueDate={modal.nextDueDate}
          timezone={userTimezone}
          onClose={() => {
            setEarlyFundingModals((prev) =>
              prev.filter((m) => m.planId !== modal.planId)
            );
          }}
        />
      ))}
    </div>
  );
}
