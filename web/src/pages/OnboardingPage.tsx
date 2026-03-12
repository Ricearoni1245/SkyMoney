import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import CurrencyInput from "../components/CurrencyInput";
import { apiPost, http } from "../api/http";
import { categoriesApi } from "../api/categories";
import { fixedPlansApi } from "../api/fixedPlans";
import { budgetApi } from "../api/budget";
import { useToast } from "../components/Toast";
import ThemeToggle from "../components/ThemeToggle";
import OnboardingTracker from "../components/OnboardingTracker";
import type { DashboardResponse } from "../hooks/useDashboard";
import { getTodayInTimezone, dateStringToUTCMidnight, getBrowserTimezone, addDaysToDate, formatDateInTimezone } from "../utils/timezone";

type Step = 1 | 2 | 3 | 4 | 5 | 6;

type IncomeType = "regular" | "irregular";
type BudgetConservatism = "tight" | "moderate" | "relaxed" | "custom";
type FixedAmountMode = "fixed" | "estimated";

type VariableCat = {
  id: string;
  name: string;
  percent: number; // percent 0..100
  priority: number; // display / allocation order
  isSavings?: boolean;
};

type AutoPaySchedule = {
  frequency: "weekly" | "biweekly" | "monthly" | "daily" | "custom";
  dayOfWeek?: number;
  dayOfMonth?: number;
  everyNDays?: number;
  minFundingPercent: number;
};

type FixedItem = {
  id: string;
  name: string;
  amountCents: number; // absolute amount
  amountMode: FixedAmountMode;
  priority: number;
  dueOn: string; // yyyy-mm-dd
  frequency?: "one-time" | "weekly" | "biweekly" | "monthly";
  autoPayEnabled?: boolean;
  schedule?: AutoPaySchedule;
  nextPaymentDate?: string;
};

const LS_KEY = "onboarding.v2"; // bump to avoid clashing with prior data
const fmtMoney = (cents: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format((cents ?? 0) / 100);
const formatCentsForInput = (cents: number) => {
  if (!Number.isFinite(cents) || cents <= 0) return "";
  const value = (cents / 100).toFixed(2);
  return value.replace(/\.00$/, "");
};
const parseCurrencyToCents = (value: string) => {
  const cleaned = value.replace(/,/g, ".").replace(/[^0-9.]/g, "");
  const [whole, ...fractionParts] = cleaned.split(".");
  const fraction = fractionParts.join("");
  const normalized =
    fraction.length > 0 ? `${whole}.${fraction.slice(0, 2)}` : whole;
  const parsed = Number.parseFloat(normalized || "0");
  return Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
};
const defaultSchedule = (): AutoPaySchedule => ({
  frequency: "monthly",
  minFundingPercent: 100,
});
const DEFAULT_SAVINGS_PERCENT = 20;
const MIN_SAVINGS_PERCENT = DEFAULT_SAVINGS_PERCENT;
const normalizeCategoryName = (value: string) => value.trim().toLowerCase();
const normalizePercentValue = (value: unknown) => {
  const parsed =
    typeof value === "number"
      ? value
      : Number.parseFloat(String(value ?? ""));
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(0, Math.min(100, Math.round(parsed)));
};
const createDefaultSavingsCategory = (): VariableCat => ({
  id: crypto.randomUUID(),
  name: "savings",
  percent: DEFAULT_SAVINGS_PERCENT,
  priority: 1,
  isSavings: true,
});

export default function OnboardingPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { push } = useToast();

  // Detect user's timezone
  const userTimezone = getBrowserTimezone();

  // recovery / existing data detection
  const [dashboardSnapshot, setDashboardSnapshot] = useState<DashboardResponse | null>(null);
  const [recovering, setRecovering] = useState(false);
  const [resetting, setResetting] = useState(false);

  // steps
  const [step, setStep] = useState<Step>(1);

  // basics
  const [displayName, setDisplayName] = useState("");
  const [incomeType, setIncomeType] = useState<IncomeType>("regular");
  const [budgetCents, setBudgetCents] = useState<number>(0);
  const [budgetInput, setBudgetInput] = useState<string>("");
  const [budgetPeriod, setBudgetPeriod] = useState<"weekly" | "biweekly" | "monthly">("monthly");
  const [budgetConservatism, setBudgetConservatism] = useState<BudgetConservatism>("moderate");
  const [customFixedPercentage, setCustomFixedPercentage] = useState<number>(50);
  const [nextIncomeDate, setNextIncomeDate] = useState<string>(""); // For regular income users

  // variable (percent)
  const [vars, setVars] = useState<VariableCat[]>(() => [createDefaultSavingsCategory()]);

  // fixed (amount)
  const [fixeds, setFixeds] = useState<FixedItem[]>([]);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // ── restore
  useEffect(() => {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (!raw) return;
      const s = JSON.parse(raw);
      if (s.step) setStep(s.step);
      if (s.displayName) setDisplayName(s.displayName);
      if (s.incomeType) setIncomeType(s.incomeType);
      if (Number.isFinite(s.budgetCents)) {
        setBudgetCents(s.budgetCents);
        setBudgetInput(formatCentsForInput(s.budgetCents));
      }
      if (s.nextIncomeDate) setNextIncomeDate(s.nextIncomeDate);
      if (s.budgetPeriod) setBudgetPeriod(s.budgetPeriod);
      if (s.budgetConservatism) setBudgetConservatism(s.budgetConservatism);
      if (Number.isFinite(s.customFixedPercentage)) setCustomFixedPercentage(s.customFixedPercentage);
      if (Array.isArray(s.vars) && s.vars.length > 0) {
        setVars(
          s.vars.map((v: VariableCat) => ({
            ...v,
            name: normalizeCategoryName(v.name ?? ""),
            percent: normalizePercentValue(v.percent),
          }))
        );
      }
      if (Array.isArray(s.fixeds))
        setFixeds(
          s.fixeds.map((f: FixedItem) => ({
            ...f,
            amountMode: f.amountMode === "estimated" ? "estimated" : "fixed",
            schedule: f.schedule ?? defaultSchedule(),
            autoPayEnabled: !!f.autoPayEnabled,
          }))
        );
    } catch {}
  }, []);

  // attempt to load current dashboard to detect partial or completed setup
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const snap = await http<DashboardResponse>("/dashboard");
        if (cancelled) return;
        setDashboardSnapshot(snap);
        // If fully set up already AND no local in-progress (step < 5) then redirect.
        if (snap.hasBudgetSetup) {
          // If user refreshed after success we should not force them to redo.
          push("ok", "Budget already set up – redirecting to dashboard.");
          navigate("/", { replace: true });
        }
      } catch (e: any) {
        // silently ignore (likely not authenticated yet)
      }
    })();
    return () => { cancelled = true; };
  }, [navigate, push]);

  // ── persist
  useEffect(() => {
    localStorage.setItem(
      LS_KEY,
      JSON.stringify({ step, displayName, incomeType, budgetCents, budgetPeriod, budgetConservatism, customFixedPercentage, nextIncomeDate, vars, fixeds })
    );
  }, [step, displayName, incomeType, budgetCents, budgetPeriod, budgetConservatism, customFixedPercentage, nextIncomeDate, vars, fixeds]);

  // ── computed
  const varsTotal = useMemo(
    () => vars.reduce((s, v) => s + normalizePercentValue(v.percent), 0),
    [vars]
  );
  const savingsTotal = useMemo(
    () =>
      vars.reduce(
        (s, v) => s + (v.isSavings ? normalizePercentValue(v.percent) : 0),
        0
      ),
    [vars]
  );
  const varsRemaining = Math.max(0, 100 - varsTotal);
  const duplicateVarNames = useMemo(() => {
    const counts = new Map<string, number>();
    vars.forEach((v) => {
      const key = normalizeCategoryName(v.name);
      if (!key) return;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    });
    return Array.from(counts.entries())
      .filter(([, count]) => count > 1)
      .map(([name]) => name);
  }, [vars]);
  const hasMissingVarNames = useMemo(
    () => vars.some((v) => !normalizeCategoryName(v.name)),
    [vars]
  );
  const fixedTotal = useMemo(
    () => fixeds.reduce((s, f) => s + (f.amountCents || 0), 0),
    [fixeds]
  );

  // ── guards
  const canNext1 = displayName.trim().length >= 2;
  const canNext2 = !!incomeType;
  
  // Validation helper for next income date
  const validateNextIncomeDate = (): string | null => {
    if (incomeType !== "regular" || !nextIncomeDate) return null;
    
    // Compare date strings directly to avoid timezone issues
    const todayStr = getTodayInTimezone(userTimezone);
    
    // Must be today or in the future
    if (nextIncomeDate < todayStr) {
      return "Next income date must be today or in the future";
    }
    
    // Calculate expected date range based on frequency
    const maxDays = budgetPeriod === "weekly" ? 7 : budgetPeriod === "biweekly" ? 14 : 31;
    // Calculate max date by adding days to today
    const maxDateStr = addDaysToDate(todayStr, maxDays, userTimezone);
    
    if (nextIncomeDate > maxDateStr) {
      return `For ${budgetPeriod} income, next income should be within ${maxDays} days`;
    }
    
    return null;
  };
  
  const canNext3 =
    incomeType === "irregular"
      ? budgetCents > 0
      : budgetCents > 0 && budgetPeriod && nextIncomeDate && !validateNextIncomeDate();
      
  const canNext4 =
    vars.length > 0 && 
    varsTotal === 100 && 
    !hasMissingVarNames &&
    vars.some((v) => v.isSavings) &&
    savingsTotal >= MIN_SAVINGS_PERCENT &&
    duplicateVarNames.length === 0;
  const canNext5 =
    fixeds.every((f) => f.name.trim()) &&
    fixeds.every((f) => f.amountCents >= 0);

  // ── nav
  const next = () => setStep((s) => Math.min(6, s + 1) as Step);
  const back = () => setStep((s) => Math.max(1, s - 1) as Step);

  // ── DnD (native)
  const dragId = useRef<string | null>(null);
  const onDragStart = (e: React.DragEvent, id: string) => {
    dragId.current = id;
    e.dataTransfer.effectAllowed = "move";
  };
  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  };

  const reorder = <T extends { id: string }>(list: T[], overId: string) => {
    const from = dragId.current;
    if (!from || from === overId) return list;
    const src = list.findIndex((x) => x.id === from);
    const dst = list.findIndex((x) => x.id === overId);
    if (src < 0 || dst < 0) return list;
    const copy = [...list];
    const [moved] = copy.splice(src, 1);
    copy.splice(dst, 0, moved);
    return copy;
  };

  // ── variable ops
  const addVar = () =>
    setVars((list) => [
      ...list,
      {
        id: crypto.randomUUID(),
        name: "",
        percent: 0,
        priority: list.length + 1,
        isSavings: false,
      },
    ]);
  const updateVar = (id: string, patch: Partial<VariableCat>) =>
    setVars((list) => {
      return list.map((v) =>
        v.id === id
          ? { 
              ...v, 
              ...patch, 
              ...(patch.name !== undefined ? { name: normalizeCategoryName(patch.name) } : {}),
            }
          : v
      );
    });
  const removeVar = (id: string) =>
    setVars((list) =>
      list.filter((v) => v.id !== id).map((v, i) => ({ ...v, priority: i + 1 }))
    );
  const onDropVar = (e: React.DragEvent, overId: string) => {
    e.preventDefault();
    const reordered = reorder(vars, overId);
    if (reordered !== vars) {
      setVars(reordered.map((v, i) => ({ ...v, priority: i + 1 })));
    }
    dragId.current = null;
  };

  // ── fixed ops
  const addFixed = () =>
    setFixeds((list) => [
      ...list,
      {
        id: crypto.randomUUID(),
        name: "",
        amountCents: 0,
        amountMode: "fixed",
        priority: list.length + 1,
        dueOn: getTodayInTimezone(userTimezone),
        frequency: "monthly",
        autoPayEnabled: false,
        schedule: defaultSchedule(),
        nextPaymentDate: getTodayInTimezone(userTimezone),
      },
    ]);
  const updateFixed = (id: string, patch: Partial<FixedItem>) =>
    setFixeds((list) =>
      list.map((v) => (v.id === id ? { ...v, ...patch } : v))
    );
  const removeFixed = (id: string) =>
    setFixeds((list) =>
      list.filter((v) => v.id !== id).map((v, i) => ({ ...v, priority: i + 1 }))
    );
  const onDropFixed = (e: React.DragEvent, overId: string) => {
    e.preventDefault();
    const reordered = reorder(fixeds, overId);
    if (reordered !== fixeds) {
      setFixeds(reordered.map((v, i) => ({ ...v, priority: i + 1 })));
    }
    dragId.current = null;
  };

  // ── finish
  const getFixedExpensePercentage = (conservatism: BudgetConservatism): number => {
    switch (conservatism) {
      case "tight": return 60;
      case "moderate": return 40;
      case "relaxed": return 20;
      case "custom": return customFixedPercentage;
      default: return 40;
    }
  };

  async function handleFinish() {
    if (!canNext5) {
      setError("Please complete all steps before finishing.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      // 1) name and income config
      const trimmed = displayName.trim();
      if (trimmed)
        await http("/me", { method: "PATCH", body: { displayName: trimmed } });
      
      // Set user income configuration (including detected timezone)
      const userConfigPayload = { 
        incomeType,
        incomeFrequency: incomeType === "regular" ? budgetPeriod : undefined,
        totalBudgetCents: budgetCents,
        firstIncomeDate: incomeType === "regular" && nextIncomeDate ? dateStringToUTCMidnight(nextIncomeDate, userTimezone) : null,
        timezone: userTimezone,
        ...(incomeType === "irregular"
          ? { fixedExpensePercentage: getFixedExpensePercentage(budgetConservatism) }
          : {}),
      };
      console.log("Sending user config with timezone:", userConfigPayload);
      await http("/user/config", { 
        method: "PATCH", 
        body: userConfigPayload
      });

      // 2) variable categories
      await seedVariableCategories(vars);

      // 3) fixed plans (cleanup then create to avoid duplicates on re-run)
      try {
        const snapshot = await http<DashboardResponse>("/dashboard");
        const existingPlans = snapshot?.fixedPlans ?? [];
        for (const plan of existingPlans) {
          try {
            await fixedPlansApi.delete(plan.id);
            console.log(`Deleted existing fixed plan ${plan.id} (${plan.name})`);
          } catch (e) {
            console.warn(`Failed deleting fixed plan ${plan.id}:`, e);
          }
        }
      } catch (e) {
        console.warn("Failed to fetch existing fixed plans for cleanup", e);
      }
      for (const [i, f] of fixeds.entries()) {
        const name = f.name.trim();
        if (!name) continue; // skip empties just in case
        try {
          const amountMode = f.amountMode ?? "fixed";
          const planAmountCents = Math.max(0, f.amountCents || 0);
          const schedule = f.autoPayEnabled
            ? {
                frequency: "monthly" as const,
                minFundingPercent: 100,
              }
            : undefined;
          // Convert date to ISO with proper timezone handling
          const dueDate = f.dueOn || getTodayInTimezone(userTimezone);
          const dueOnISO = dateStringToUTCMidnight(dueDate, userTimezone);
          const nextPaymentDate = f.autoPayEnabled && f.dueOn
            ? dueOnISO
            : undefined;
          
          const created = await fixedPlansApi.create({
            name,
            totalCents: planAmountCents,
            fundedCents: 0,
            amountMode,
            estimatedCents: amountMode === "estimated" ? planAmountCents : null,
            priority: i + 1,
            dueOn: dueOnISO,
            frequency: f.frequency,
            autoPayEnabled: !!f.autoPayEnabled && !!schedule,
            paymentSchedule: schedule,
            nextPaymentDate,
          });
          console.log(`Created fixed plan '${name}' id=${created.id}`);
        } catch (err: any) {
          if (err?.message?.includes("already exists")) {
            throw new Error(`Fixed plan name '${name}' already exists. Use a different name.`);
          }
          throw err;
        }
      }

      // 4) optional: seed budget as income or budget allocation
      if (budgetCents > 0) {
        if (incomeType === "irregular") {
          // Use budget funding for irregular income with conservatism-based percentage
          await budgetApi.fund({ 
            newIncomeCents: budgetCents,
            fixedExpensePercentage: getFixedExpensePercentage(budgetConservatism),
          });
        } else {
          // Use regular income allocation for regular income
          await apiPost("/income", { amountCents: budgetCents });
        }
      }

      localStorage.removeItem(LS_KEY);
      await qc.invalidateQueries({ queryKey: ["dashboard"] });
      push("ok", "Budget setup complete!");
      navigate("/");
    } catch (err: any) {
      setError(err?.message ?? "Failed to finish onboarding");
    } finally {
      setSaving(false);
    }
  }

  // ----- recovery helpers -----
  const hasPartialServerState = useMemo(() => {
    if (!dashboardSnapshot) return false;
    const vc = dashboardSnapshot.variableCategories.length;
    const fp = dashboardSnapshot.fixedPlans.length;
    // Partial if either exists but setup flag false
    return (vc > 0 || fp > 0) && !dashboardSnapshot.hasBudgetSetup;
  }, [dashboardSnapshot]);

  async function resetServerBudget() {
    if (!dashboardSnapshot) return;
    setResetting(true);
    try {
      // delete variable categories
      for (const cat of dashboardSnapshot.variableCategories) {
        try { await categoriesApi.delete(cat.id); } catch {}
      }
      // delete fixed plans
      for (const plan of dashboardSnapshot.fixedPlans) {
        try { await fixedPlansApi.delete(plan.id); } catch {}
      }
      await qc.invalidateQueries({ queryKey: ["dashboard"] });
      setDashboardSnapshot(null);
      // clear local progress, preserve name + budget if user wants
      setVars([createDefaultSavingsCategory()]);
      setFixeds([]);
      setStep(4); // jump to variable category step for redo
      localStorage.setItem(LS_KEY, JSON.stringify({ 
        step: 4, displayName, incomeType, budgetCents, budgetPeriod, budgetConservatism, 
        vars: [createDefaultSavingsCategory()], fixeds: [] 
      }));
      push("ok", "Previous partial setup cleared. Start fresh.");
    } catch (e: any) {
      push("err", e?.message ?? "Failed to reset budget");
    } finally {
      setResetting(false);
    }
  }

  function resumeServerState() {
    if (!dashboardSnapshot) return;
    setRecovering(true);
    try {
      // Map server categories/plans into local state so user can adjust
      setVars(
        dashboardSnapshot.variableCategories.map((c, i) => ({
          id: c.id,
          name: normalizeCategoryName(c.name),
          percent: normalizePercentValue(c.percent),
          priority: i + 1,
          isSavings: !!c.isSavings,
        }))
      );
      setFixeds(
        dashboardSnapshot.fixedPlans.map((p, i) => ({
          id: p.id,
          name: p.name,
          amountCents:
            (p as any).amountMode === "estimated"
              ? Number((p as any).estimatedCents ?? p.totalCents)
              : p.totalCents,
          amountMode: (p as any).amountMode === "estimated" ? "estimated" : "fixed",
          priority: i + 1,
          dueOn: p.dueOn,
          autoPayEnabled: false,
          schedule: defaultSchedule(),
          nextPaymentDate: p.dueOn?.slice(0, 10),
        }))
      );
      setStep(4); // let user adjust categories first
      push("ok", "Loaded existing partial setup. Adjust and finish.");
    } finally {
      setRecovering(false);
    }
  }

  // ── UI
  const topNavBack = step > 1 ? { label: "Back", onClick: back } : undefined;
  const topNavNext = step === 6
    ? {
        label: saving ? "Setting up your budget..." : "Complete Setup",
        onClick: handleFinish,
        disabled: saving,
      }
    : step === 5
      ? { label: "Review Setup", onClick: next, disabled: !canNext5 }
      : step === 4
        ? { label: "Continue", onClick: next, disabled: !canNext4 }
        : step === 3
          ? { label: "Continue", onClick: next, disabled: !canNext3 }
          : step === 2
            ? { label: "Continue", onClick: next, disabled: !canNext2 }
            : { label: "Continue", onClick: next, disabled: !canNext1 };

  return (
    <div className="min-h-screen bg-[--color-bg] fade-in onboarding-page">
      {/* Hero Header */}
      <header className="onboarding-header">
        <div className="container max-w-4xl">
          <div className="onboarding-theme-toggle">
            <ThemeToggle size="sm" />
          </div>
          <div className="onboarding-hero">
            <h1 className="onboarding-title">Welcome to SkyMoney</h1>
            <p className="onboarding-subtitle">Let's set up your budget in just a few steps</p>
          </div>
        </div>
      </header>

      <div className="container max-w-4xl space-y-6 onboarding-wrap">
        {/* Progress Steps */}
        <div>
          <Stepper step={step} />
        </div>

        <div className="onboarding-top-nav card">
          <Actions back={topNavBack} next={topNavNext} />
        </div>

        {/* Recovery Banner */}
        {hasPartialServerState && (
          <div className="max-w-3xl mx-auto">
            <div className="card row gap-4 items-center justify-between p-4 border border-amber-400 bg-amber-50 dark:bg-amber-900/20">
              <div className="stack text-sm">
                <strong>Partial setup detected</strong>
                <span className="muted">Previous categories or fixed plans exist but totals are incomplete. Resume or reset to start fresh.</span>
              </div>
              <div className="row gap-2">
                <button
                  type="button"
                  className="btn"
                  disabled={recovering || resetting}
                  onClick={resumeServerState}
                >
                  {recovering ? 'Loading…' : 'Resume'}
                </button>
                <button
                  type="button"
                  className="btn danger"
                  disabled={recovering || resetting}
                  onClick={resetServerBudget}
                >
                  {resetting ? 'Resetting…' : 'Reset'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Step 1: name */}
      {step === 1 && (
        <section className="container max-w-2xl onboarding-step">
            <div className="card stack fade-in text-center onboarding-card">
              <h2 className="section-title text-xl">What should we call you?</h2>
              <p className="muted text-sm mb-4">This will help personalize your experience</p>
              <div className="stack max-w-md mx-auto w-full px-2">
                <label className="stack text-left">
                  <input
                    className="input text-center"
                    placeholder="e.g., Alex"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    autoFocus
                  />
                </label>
                <Actions
                  next={{ label: "Continue", onClick: next, disabled: !canNext1 }}
                />
              </div>
            </div>
          </section>
        )}

      {/* Step 2: Income Type */}
      {step === 2 && (
          <section className="container max-w-3xl onboarding-step">
            <div className="card stack fade-in onboarding-card">
              <div className="text-center mb-4 sm:mb-6">
                <h2 className="section-title text-xl">How do you receive income?</h2>
                <p className="muted text-sm">
                  This helps us optimize your budget allocation. Next, you'll enter your total budget amount.
                </p>
              </div>
              
              <div className="grid gap-3 sm:gap-4 md:grid-cols-2 max-w-4xl mx-auto">
                <button
                  type="button"
                  className={`income-type-card ${
                    incomeType === "regular" 
                      ? "income-type-selected border-blue-400 bg-blue-50 dark:bg-blue-900/20" 
                      : "border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600"
                  }`}
                  onClick={() => setIncomeType("regular")}
                >
                  <div className="stack gap-2 sm:gap-3">
                    <div className="row gap-2 sm:gap-3 items-center">
                      <div className={`w-4 h-4 rounded-full border-2 ${
                        incomeType === "regular" 
                          ? "bg-blue-500 border-blue-500" 
                          : "border-gray-300"
                      }`} />
                      <h3 className="font-bold text-base sm:text-lg">Regular Schedule</h3>
                    </div>
                    <div className="stack gap-1 sm:gap-2 text-sm">
                      <p className="font-medium text-green-600 dark:text-green-400">Consistent, predictable income</p>
                      <p className="font-medium text-green-600 dark:text-green-400">Automatic budget allocation when you add income</p>
                      <p className="muted text-xs sm:text-sm">Perfect for salaried employees or consistent freelancers</p>
                      <p className="text-xs muted italic hidden sm:block">You can add income anytime for automatic allocation</p>
                    </div>
                  </div>
                </button>
                
                <button
                  type="button"
                  className={`income-type-card ${
                    incomeType === "irregular" 
                      ? "income-type-selected border-orange-400 bg-orange-50 dark:bg-orange-900/20" 
                      : "border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600"
                  }`}
                  onClick={() => setIncomeType("irregular")}
                >
                  <div className="stack gap-2 sm:gap-3">
                    <div className="row gap-2 sm:gap-3 items-center">
                      <div className={`w-4 h-4 rounded-full border-2 ${
                        incomeType === "irregular" 
                          ? "bg-orange-500 border-orange-500" 
                          : "border-gray-300"
                      }`} />
                      <h3 className="font-bold text-base sm:text-lg">Irregular Income</h3>
                    </div>
                    <div className="stack gap-1 sm:gap-2 text-sm">
                      <p className="font-medium text-blue-600 dark:text-blue-400">Variable freelance or contract work</p>
                      <p className="font-medium text-blue-600 dark:text-blue-400">Commission-based earnings</p>
                      <p className="font-medium text-blue-600 dark:text-blue-400 hidden sm:block">Seasonal or project-based income</p>
                      <p className="muted text-xs sm:text-sm">Uses budget simulation instead of automatic allocation</p>
                      <p className="text-xs muted italic hidden sm:block">Income can be added anytime for budget simulation</p>
                    </div>
                  </div>
                </button>
              </div>
              
              <Actions
                back={{ label: "Back", onClick: back }}
                next={{ label: "Continue", onClick: next, disabled: !canNext2 }}
              />
            </div>
          </section>
        )}

      {/* Step 3: Budget */}
      {step === 3 && (
          <section className="container max-w-4xl onboarding-step">
            <div className="max-w-2xl mx-auto">
              <div className="card stack fade-in text-center onboarding-card">
              <h2 className="section-title text-xl">What's your total budget?</h2>
              <p className="muted text-sm mb-4">
                This is the total amount you plan to allocate across all your expenses and savings.
              </p>
              
              {incomeType === "regular" && (
                <div className="mb-4 stack gap-3 sm:gap-4">
                  <label className="stack text-sm w-full px-2">
                    <span className="muted mb-2">How often do you receive income?</span>
                    <select
                      className="input text-center w-full"
                      value={budgetPeriod}
                      onChange={(e) => setBudgetPeriod(e.target.value as typeof budgetPeriod)}
                    >
                      <option value="weekly">Weekly</option>
                      <option value="biweekly">Bi-weekly</option>
                      <option value="monthly">Monthly</option>
                    </select>
                  </label>
                  
                  <label className="stack text-sm w-full px-2">
                    <span className="muted mb-2">When is your next income arriving?</span>
                    <input
                      type="date"
                      className="input text-center w-full"
                      value={nextIncomeDate}
                      onChange={(e) => setNextIncomeDate(e.target.value)}
                      min={getTodayInTimezone(userTimezone)}
                    />
                    {validateNextIncomeDate() && (
                      <span className="text-xs text-red-600 dark:text-red-400 mt-1">
                        {validateNextIncomeDate()}
                      </span>
                    )}
                  </label>
                  
                  <p className="text-xs muted mt-1 px-2">
                    This helps us calculate the correct number of pay periods for your fixed expenses
                  </p>
                </div>
              )}
              
              {incomeType === "irregular" && (
                <div className="mb-4 stack gap-4 px-2">
                  <label className="stack text-sm w-full">
                    <span className="muted mb-2">Fixed expense allocation</span>
                    <select
                      className="input text-center w-full"
                      value={budgetConservatism}
                      onChange={(e) => setBudgetConservatism(e.target.value as BudgetConservatism)}
                    >
                      <option value="tight">Tight - 60% to bills</option>
                      <option value="moderate">Moderate - 40% to bills</option>
                      <option value="relaxed">Relaxed - 20% to bills</option>
                      <option value="custom">Custom percentage</option>
                    </select>
                  </label>
                  
                  {budgetConservatism === "custom" && (
                    <label className="stack text-sm w-full">
                      <span className="muted mb-2">Custom percentage for fixed expenses</span>
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <input
                          type="number"
                          className="input text-center w-full"
                          min={0}
                          max={100}
                          value={customFixedPercentage}
                          onChange={(e) => setCustomFixedPercentage(Math.max(0, Math.min(100, Number(e.target.value))))}
                        />
                        <span className="text-sm muted">%</span>
                      </div>
                    </label>
                  )}
                  
                  <p className="text-xs muted mt-1">
                    {budgetConservatism === "custom" 
                      ? `${customFixedPercentage}% of each income will go toward fixed expenses, ${100 - customFixedPercentage}% to variable spending`
                      : "This affects how much of each income goes toward fixed expenses vs variable spending"}
                  </p>
                </div>
              )}
              
              <div className="w-full px-2">
                <p className="muted text-xs mb-2">
                  Enter your total budget in the amount field below (decimals are supported, e.g. 2450.75).
                </p>
                <CurrencyInput
                  className="input text-center text-xl font-bold w-full"
                  value={budgetInput}
                  onValue={(nextValue) => {
                    setBudgetInput(nextValue);
                    setBudgetCents(parseCurrencyToCents(nextValue));
                  }}
                />
                <Actions
                  back={{ label: "Back", onClick: back }}
                  next={{ label: "Continue", onClick: next, disabled: !canNext3 }}
                />

                <div className="mt-8 pt-6 border-t border-[--color-ink]/20">
                  <OnboardingTracker
                    step={step}
                    budgetCents={budgetCents}
                    vars={vars}
                    fixeds={fixeds}
                    incomeType={incomeType}
                    budgetPeriod={budgetPeriod}
                    firstIncomeDate={nextIncomeDate || undefined}
                    userTimezone={userTimezone}
                    conservatismPercent={
                      incomeType === "irregular"
                        ? budgetConservatism === "tight" ? 60
                          : budgetConservatism === "moderate" ? 40
                          : budgetConservatism === "relaxed" ? 20
                          : customFixedPercentage
                        : undefined
                    }
                  />
                </div>
              </div>
              </div>
            </div>
          </section>
        )}

      {/* Step 4: Variable (percent) */}
      {step === 4 && (
          <section className="container max-w-4xl onboarding-step">
            <div className="card stack fade-in onboarding-card">
              <div className="text-center mb-4 sm:mb-6">
                <h2 className="section-title text-xl">Variable Categories</h2>
                <p className="muted text-sm">Allocate your budget by percentage (must total 100%)</p>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-center text-sm mb-4">
                <span className="badge">Remaining: {varsRemaining}%</span>
                <span className="muted">Total: {varsTotal}%</span>
                <button className="btn primary w-full sm:w-auto" type="button" onClick={addVar}>
                  + Add Category
                </button>
              </div>

              <div className="stack space-y-2">
                {vars.map((v) => (
                  <article
                    key={v.id}
                    className={`category-row ${
                      v.isSavings ? 'category-row-savings' : ''
                    }`}
                    draggable
                    onDragStart={(e) => onDragStart(e, v.id)}
                    onDragOver={onDragOver}
                    onDrop={(e) => onDropVar(e, v.id)}
                  >
                    <div className="category-row-top">
                      <span className="category-priority">{v.priority}</span>
                      <input
                        className={`category-name-input ${v.isSavings ? 'category-name-savings' : ''}`}
                        placeholder={v.isSavings ? "Savings" : "Category name"}
                        value={v.name}
                        onChange={(e) => updateVar(v.id, { name: e.target.value })}
                      />
                    </div>

                    <div className="category-row-bottom">
                      <div className="category-percent">
                        <input
                          className="category-percent-input"
                          type="number"
                          min={0}
                          max={100}
                          value={v.percent}
                          onChange={(e) => {
                            const raw = Math.max(
                              0,
                              Math.min(100, Math.floor(Number(e.target.value) || 0))
                            );
                            const diff = raw - (v.percent || 0);
                            if (diff > varsRemaining) return;
                            updateVar(v.id, { percent: raw });
                          }}
                        />
                        <span className="category-percent-symbol">%</span>
                      </div>
                      
                      <button
                        type="button"
                        className={`category-savings-btn ${v.isSavings ? 'category-savings-active' : ''}`}
                        onClick={() => updateVar(v.id, { isSavings: !v.isSavings })}
                      >
                        {v.isSavings ? 'Savings ✓' : 'Savings'}
                      </button>

                      <button
                        className="category-remove-btn"
                        type="button"
                        onClick={() => removeVar(v.id)}
                      >
                        Remove
                      </button>
                    </div>
                  </article>
                ))}
              </div>

              {vars.length === 0 && (
                <div className="text-center p-4">
                  <div className="muted text-sm mb-2">
                    Add categories to allocate your budget by percentage
                  </div>
                  <p className="text-xs muted">
                    Examples: Groceries (30%), Entertainment (10%), Savings (20%)
                  </p>
                </div>
              )}

              {hasMissingVarNames && (
                <div className="toast-err">
                  Every category needs a name before you can continue.
                </div>
              )}
              
              {varsTotal !== 100 && varsTotal > 0 && (
                <div className="toast-err">
                  Categories must total <strong>100%</strong>. Current: <strong>{varsTotal}%</strong>
                </div>
              )}
              
              {varsTotal === 100 && !vars.some(v => v.isSavings) && (
                <div className="toast-err">
                  Please mark at least one category as <strong> Savings</strong>
                </div>
              )}

              {varsTotal === 100 &&
                vars.some((v) => v.isSavings) &&
                savingsTotal < MIN_SAVINGS_PERCENT && (
                  <div className="toast-err">
                    Savings must total at least <strong>{MIN_SAVINGS_PERCENT}%</strong>{" "}
                    (currently <strong>{savingsTotal}%</strong>)
                  </div>
                )}
              
              {duplicateVarNames.length > 0 && (
                <div className="toast-err">
                  Duplicate expense names: <strong>{duplicateVarNames.join(", ")}</strong>
                </div>
              )}

              <Actions
                back={{ label: "Back", onClick: back }}
                next={{ label: "Continue", onClick: next, disabled: !canNext4 }}
              />

              <div className="mt-8 pt-6 border-t border-[--color-ink]/20">
                <OnboardingTracker
                  step={step}
                  budgetCents={budgetCents}
                  vars={vars}
                  fixeds={fixeds}
                  incomeType={incomeType}
                  budgetPeriod={budgetPeriod}
                  firstIncomeDate={nextIncomeDate || undefined}
                  userTimezone={userTimezone}
                  conservatismPercent={
                    incomeType === "irregular"
                      ? budgetConservatism === "tight" ? 60
                        : budgetConservatism === "moderate" ? 40
                        : budgetConservatism === "relaxed" ? 20
                        : customFixedPercentage
                      : undefined
                  }
                />
              </div>
            </div>
          </section>
        )}

      {/* Step 5: Fixed (amount) */}
      {step === 5 && (
          <section className="container max-w-5xl onboarding-step">
            <div className="card stack fade-in onboarding-card">
              <div className="text-center mb-4 sm:mb-6">
                <h2 className="section-title text-xl">Fixed Expenses</h2>
                <p className="muted text-sm">
                  {incomeType === "regular" 
                    ? "Set fixed or estimated amounts for recurring bills and expenses" 
                    : "Set fixed or estimated amounts and choose payment planning options"}
                </p>
              </div>

              <div className="flex justify-center mb-2">
                <button className="btn primary w-full sm:w-auto" type="button" onClick={addFixed}>
                  + Add Fixed Expense
                </button>
              </div>

              <div className="stack space-y-2">
                {fixeds.map((f) => (
                  <article
                    key={f.id}
                    className="fixed-expense-row"
                    draggable
                    onDragStart={(e) => onDragStart(e, f.id)}
                    onDragOver={onDragOver}
                    onDrop={(e) => onDropFixed(e, f.id)}
                  >
                    <div className="fixed-expense-top">
                      <span className="category-priority">{f.priority}</span>
                      <input
                        className="fixed-expense-name"
                        placeholder="Expense name"
                        value={f.name}
                        onChange={(e) => updateFixed(f.id, { name: e.target.value })}
                      />
                      <button
                        className="category-remove-btn"
                        type="button"
                        onClick={() => removeFixed(f.id)}
                      >
                        Remove
                      </button>
                    </div>
                    <div className="fixed-expense-fields">
                      <select
                        className="fixed-expense-select"
                        value={f.amountMode}
                        onChange={(e) =>
                          updateFixed(f.id, {
                            amountMode: (e.target.value as FixedAmountMode) || "fixed",
                          })
                        }
                      >
                        <option value="fixed">Fixed</option>
                        <option value="estimated">Estimated</option>
                      </select>
                      <CurrencyInput
                        className="fixed-expense-input"
                        valueCents={f.amountCents}
                        onChange={(c) => updateFixed(f.id, { amountCents: c })}
                      />
                      <input
                        className="fixed-expense-input"
                        type="date"
                        value={f.dueOn}
                        onChange={(e) => updateFixed(f.id, { dueOn: e.target.value })}
                      />
                      <select
                        className="fixed-expense-select"
                        value={f.frequency || ""}
                        onChange={(e) => updateFixed(f.id, { frequency: e.target.value as any || undefined })}
                      >
                        <option value="">Frequency</option>
                        <option value="one-time">One-time</option>
                        <option value="weekly">Weekly</option>
                        <option value="biweekly">Biweekly</option>
                        <option value="monthly">Monthly</option>
                      </select>
                    </div>
                    {f.amountMode === "estimated" && (
                      <div className="text-xs muted mt-2">
                        Estimated bills can be true-upped later in Settings by applying the actual amount.
                      </div>
                    )}

                    <label className="fixed-expense-checkbox">
                      <input
                        type="checkbox"
                        checked={!!f.autoPayEnabled}
                        onChange={(e) =>
                          updateFixed(f.id, {
                            autoPayEnabled: e.target.checked,
                            schedule: e.target.checked
                              ? f.schedule ?? defaultSchedule()
                              : f.schedule,
                          })
                        }
                      />
                      <span>{incomeType === "regular" ? "Enable auto-fund" : "Use payment plan"}</span>
                    </label>

                    {f.autoPayEnabled && (
                      <div className="mt-3 p-3 rounded-xl bg-[--color-panel] border">
                        {incomeType === "irregular" ? (
                          <div className="text-sm text-blue-700 dark:text-blue-300">
                            <p className="font-semibold mb-1">Payment Plan Enabled</p>
                            <p>This expense will be prioritized in budget allocation based on due date and priority.</p>
                          </div>
                        ) : (
                          <div className="text-sm text-green-700 dark:text-green-300">
                            <p className="font-semibold mb-1">Auto-Fund Enabled</p>
                            <p>This expense will be automatically paid when fully funded and due.</p>
                          </div>
                        )}
                      </div>
                    )}
                  </article>
                ))}
              </div>

              {fixeds.length === 0 && (
                <div className="text-center p-4">
                  <div className="muted text-sm mb-2">
                    Add your fixed monthly expenses
                  </div>
                  <p className="text-xs muted">
                    Examples: Rent, Insurance, Internet, Phone Bill
                  </p>
                </div>
              )}

              {fixedTotal > 0 && (
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-center p-4 bg-[--color-panel] rounded-xl">
                  <span className="badge">Total Fixed Expenses</span>
                  <span className="font-bold text-lg font-mono">{fmtMoney(fixedTotal)}</span>
                </div>
              )}

              <Actions
                back={{ label: "Back", onClick: back }}
                next={{ label: "Review Setup", onClick: next, disabled: !canNext5 }}
              />

              <div className="mt-8 pt-6 border-t border-[--color-ink]/20">
                <OnboardingTracker
                  step={step}
                  budgetCents={budgetCents}
                  vars={vars}
                  fixeds={fixeds}
                  incomeType={incomeType}
                  budgetPeriod={budgetPeriod}
                  firstIncomeDate={nextIncomeDate || undefined}
                  userTimezone={userTimezone}
                  conservatismPercent={
                    incomeType === "irregular"
                      ? budgetConservatism === "tight" ? 60
                        : budgetConservatism === "moderate" ? 40
                        : budgetConservatism === "relaxed" ? 20
                        : customFixedPercentage
                      : undefined
                  }
                />
              </div>
            </div>
          </section>
        )}

      {/* Step 6: Review */}
      {step === 6 && (
          <section className="container max-w-4xl onboarding-step">
            <div className="card stack fade-in onboarding-card">
              <div className="text-center mb-4 sm:mb-8">
                <h2 className="section-title text-xl sm:text-2xl">
                  {displayName ? `${displayName}'s Budget Setup` : 'Your Budget Setup'}
                </h2>
                <p className="muted text-sm">Everything looks good? Let's get started!</p>
              </div>

              <div className="review-summary-grid">
                <div className="review-summary-card">
                  <h3 className="review-card-label">Income Type</h3>
                  <div className="review-card-value">
                    {incomeType === "regular" ? "Regular" : "Irregular"}
                  </div>
                </div>
                <div className="review-summary-card review-card-highlight">
                  <h3 className="review-card-label">Budget</h3>
                  <div className="review-card-value font-mono">{fmtMoney(budgetCents)}</div>
                </div>
                <div className="review-summary-card">
                  <h3 className="review-card-label">Fixed</h3>
                  <div className="review-card-value font-mono">{fmtMoney(fixedTotal)}</div>
                </div>
              </div>

              <div className="review-sections">
                <div className="review-section">
                  <h3 className="review-section-title">Variable Categories</h3>
                  <div className="review-items">
                    {vars.map((v, i) => (
                      <div key={v.id} className={`review-item ${
                        v.isSavings ? 'review-item-savings' : ''
                      }`}>
                        <span className="review-item-priority">#{i + 1}</span>
                        <span className={`review-item-name ${v.isSavings ? 'text-green-600 dark:text-green-400' : ''}`}>
                          {v.name || <em className="muted">Unnamed</em>}
                        </span>
                        <span className={`review-item-value ${v.isSavings ? 'text-green-600 dark:text-green-400' : ''}`}>
                          {v.percent}%
                        </span>
                      </div>
                    ))}
                    <div className="review-total">
                      <span>Total</span>
                      <span className="font-mono font-bold">{varsTotal}%</span>
                    </div>
                  </div>
                </div>

                <div className="review-section">
                  <h3 className="review-section-title">Fixed Expenses</h3>
                  {fixeds.length === 0 ? (
                    <div className="review-empty">
                      No fixed expenses added
                    </div>
                  ) : (
                    <div className="review-items">
                      {fixeds.map((f, i) => (
                        <div key={f.id} className="review-item review-item-fixed">
                          <span className="review-item-priority">#{i + 1}</span>
                          <div className="review-item-details">
                            <span className="review-item-name">
                              {f.name || <em className="muted">Unnamed</em>}
                            </span>
                            <span className="review-item-meta">
                              Due {formatDateInTimezone(f.dueOn, userTimezone)}
                            </span>
                            {f.amountMode === "estimated" && (
                              <span className="review-item-badge">
                                Estimated bill
                              </span>
                            )}
                            {f.autoPayEnabled && (
                              <span className="review-item-badge">
                                {incomeType === "irregular" ? "Payment plan" : "Auto-fund"}
                              </span>
                            )}
                          </div>
                          <span className="review-item-value">
                            {fmtMoney(f.amountCents)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-[--color-ink]/20">
                <OnboardingTracker
                  step={step}
                  budgetCents={budgetCents}
                  vars={vars}
                  fixeds={fixeds}
                  incomeType={incomeType}
                  budgetPeriod={budgetPeriod}
                  firstIncomeDate={nextIncomeDate || undefined}
                  userTimezone={userTimezone}
                  conservatismPercent={
                    incomeType === "irregular"
                      ? budgetConservatism === "tight" ? 60
                        : budgetConservatism === "moderate" ? 40
                        : budgetConservatism === "relaxed" ? 20
                        : customFixedPercentage
                      : undefined
                  }
                />
              </div>

              <div className="text-center mt-8">
                <Actions
                  back={{ label: "Back", onClick: back }}
                  next={{
                    label: saving ? "Setting up your budget..." : "Complete Setup",
                    onClick: handleFinish,
                    disabled: saving,
                  }}
                />
                {error && <div className="toast-err mt-4">{error}</div>}
                <p className="muted text-sm mt-4">
                  You can modify these settings anytime in the app.
                </p>
              </div>
            </div>
          </section>
        )}
    </div>
  );
}

function Stepper({ step }: { step: Step }) {
  const steps = [
    { n: 1, label: "Name" },
    { n: 2, label: "Income Type" },
    { n: 3, label: "Budget" },
    { n: 4, label: "Categories" },
    { n: 5, label: "Fixed Plans" },
    { n: 6, label: "Review" },
  ] as const;
  return (
    <ol className="stepper-list">
      {steps.map((s) => {
        const active = step === (s.n as Step);
        const done = (step as number) > s.n;
        return (
          <li
            key={s.n}
            className={
              "stepper-item " +
              (active 
                ? "stepper-active" 
                : done 
                ? "stepper-done" 
                : "stepper-pending")
            }
          >
            <span className={"stepper-badge " + (active ? "stepper-badge-active" : done ? "stepper-badge-done" : "")}>
              {done ? "✓" : s.n}
            </span>
            <span className="stepper-label">{s.label}</span>
          </li>
        );
      })}
    </ol>
  );
}

function Actions({
  back,
  next,
}: {
  back?: { label: string; onClick: () => void };
  next?: { label: string; onClick: () => void; disabled?: boolean };
}) {
  return (
    <div className="onboarding-actions">
      {back && (
        <button type="button" className="btn onboarding-btn-back" onClick={back.onClick}>
          {back.label}
        </button>
      )}
      <button
        type="button"
        className="btn primary onboarding-btn-next"
        onClick={next?.onClick}
        disabled={next?.disabled}
      >
        {next?.label || "Continue"}
      </button>
    </div>
  );
}

async function seedVariableCategories(vars: VariableCat[]) {
  if (vars.length === 0) return;
  // Normalize percents client-side to guarantee total = 100
  const normalizePercents = (items: VariableCat[]): VariableCat[] => {
    const cleaned = items.map((v) => ({
      ...v,
      name: v.name.trim(),
      percent: Math.max(0, Math.min(100, Math.round(v.percent || 0))),
    }));
    const sum = cleaned.reduce((s, v) => s + v.percent, 0);
    if (sum === 100) return cleaned;
    if (sum === 0) return cleaned; // avoid division by zero; UI already blocks

    // Scale to 100, then fix rounding drift by adjusting the last non-savings item if possible
    const scaled = cleaned.map((v) => ({
      ...v,
      percent: Math.max(0, Math.min(100, Math.round((v.percent * 100) / sum))),
    }));
    let drift = 100 - scaled.reduce((s, v) => s + v.percent, 0);
    if (drift !== 0) {
      // Prefer adjusting a non-savings category; else adjust the last item
      const idxToAdjust = scaled.findIndex((v) => !v.isSavings) !== -1
        ? scaled.findIndex((v) => !v.isSavings)
        : scaled.length - 1;
      scaled[idxToAdjust] = {
        ...scaled[idxToAdjust],
        percent: Math.max(0, Math.min(100, scaled[idxToAdjust].percent + drift)),
      };
      // Recompute drift once; guard if still off due to clamping
      const finalSum = scaled.reduce((s, v) => s + v.percent, 0);
      if (finalSum !== 100) {
        // Adjust the last item regardless to force exact 100 within bounds
        const j = scaled.length - 1;
        const delta = 100 - finalSum;
        scaled[j] = { ...scaled[j], percent: Math.max(0, Math.min(100, scaled[j].percent + delta)) };
      }
    }
    return scaled;
  };

  // Apply normalization and assign priorities
  const normalized = normalizePercents(vars).map((v, idx) => ({
    ...v,
    name: normalizeCategoryName(v.name),
    priority: idx + 1,
  }));

  // clear any previous categories so re-running onboarding is idempotent
  try {
    const snapshot = await http<DashboardResponse>("/dashboard");
    const existing = snapshot?.variableCategories ?? [];
    
    console.log("Existing categories before cleanup:", existing);
    
    // Delete existing categories sequentially to avoid race conditions
    for (const cat of existing) {
      try {
        console.log(`Deleting category ${cat.id} (${cat.name})`);
        await categoriesApi.delete(cat.id);
        console.log(`Successfully deleted category ${cat.id}`);
      } catch (error) {
        console.warn(`Failed to delete category ${cat.id} (${cat.name}):`, error);
        // Continue with other deletions even if one fails
      }
    }
    
    console.log("Category cleanup completed");
  } catch (error) {
    console.warn("Failed to fetch existing categories:", error);
    // ignore – dashboard call requires auth and may fail before login
  }

  // Ensure at least one savings category is selected.
  const savingsIndices = normalized.map((v, i) => (v.isSavings ? i : -1)).filter((i) => i >= 0);
  if (savingsIndices.length === 0) {
    throw new Error("Please mark one category as Savings.");
  }
  const savingsPercentTotal = normalized.reduce(
    (sum, v) => sum + (v.isSavings ? v.percent || 0 : 0),
    0
  );
  if (savingsPercentTotal < MIN_SAVINGS_PERCENT) {
    throw new Error(
      `Savings must total at least ${MIN_SAVINGS_PERCENT}% (current ${savingsPercentTotal}%).`
    );
  }

  // Final guard: total must be 100 (after normalization it should be)
  const total = normalized.reduce((s, v) => s + (v.percent || 0), 0);
  if (total !== 100) {
    throw new Error(`Variable category percents must total 100 (current ${total}).`);
  }
  const normalizedNames = normalized.map((v) => normalizeCategoryName(v.name)).filter(Boolean);
  const dupes = normalizedNames.filter((n, i) => normalizedNames.indexOf(n) !== i);
  if (dupes.length > 0) {
    throw new Error(`Duplicate expense names: ${Array.from(new Set(dupes)).join(", ")}`);
  }

  // Create categories exactly as specified; backend dashboard logic relies on exact sum.
  for (const cat of normalized) {
    try {
      const result = await categoriesApi.create({
        name: cat.name,
        percent: cat.percent,
        isSavings: !!cat.isSavings,
        priority: cat.priority,
      });
      console.log(`Created category '${cat.name}' id=${result.id} percent=${cat.percent}`);
    } catch (error: any) {
      console.error(`Failed to create category '${cat.name}':`, error);
      if (error?.message?.includes('already exists')) {
        throw new Error(`Category "${cat.name}" already exists. Use a different name.`);
      }
      throw new Error(`Failed to create category "${cat.name}": ${error?.message || 'Unknown error'}`);
    }
  }
}
