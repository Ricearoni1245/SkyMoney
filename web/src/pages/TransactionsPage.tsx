import { useMemo, useState } from "react";
import { Money } from "../components/ui";
import { Skeleton } from "../components/Skeleton";
import Pagination from "../components/Pagination";
import { useTransactionsQuery, type TxQueryParams } from "../hooks/useTransactionsQuery";
import { useDashboard } from "../hooks/useDashboard";
import { getTodayInTimezone, getBrowserTimezone, addDaysToDate } from "../utils/timezone";

export default function TransactionsPage() {
  const { data: dashboard } = useDashboard();
  const userTimezone = dashboard?.user?.timezone || getBrowserTimezone();
  
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "variable" | "fixed">("all");
  const [catFilter, setCatFilter] = useState<string>("all");
  const [dateFilter, setDateFilter] = useState<"month" | "30" | "all">("month");
  const [page, setPage] = useState(1);
  const limit = 10;

  // Get current date in user's timezone
  const todayStr = getTodayInTimezone(userTimezone);
  const [year, month] = todayStr.split('-').map(Number);
  const firstOfMonthStr = `${year}-${String(month).padStart(2, '0')}-01`;
  const thirtyAgoStr = addDaysToDate(todayStr, -30, userTimezone);

  const params = useMemo<TxQueryParams>(() => {
    const qp: TxQueryParams = {
      page,
      limit,
      sort: "date",
      direction: "desc",
    };
    const term = search.trim();
    if (term) qp.q = term;
    if (typeFilter !== "all") {
      qp.kind = typeFilter === "variable" ? "variable_spend" : "fixed_payment";
    }
    if (catFilter !== "all") {
      qp.bucketId = catFilter;
    }
    if (dateFilter === "month") {
      qp.from = firstOfMonthStr;
    } else if (dateFilter === "30") {
      qp.from = thirtyAgoStr;
    } else {
      qp.from = undefined;
    }
    return qp;
  }, [page, limit, search, typeFilter, catFilter, dateFilter, firstOfMonthStr, thirtyAgoStr]);

  const txQuery = useTransactionsQuery(params);
  const transactions = txQuery.data?.items ?? [];
  const total = txQuery.data?.total ?? 0;

  const catOptions = useMemo(() => {
    const categoryOptions = (dashboard?.variableCategories ?? []).map((c) => ({
      id: c.id,
      name: c.name,
    }));
    const planOptions = (dashboard?.fixedPlans ?? []).map((p) => ({
      id: p.id,
      name: p.name,
    }));
    return [...categoryOptions, ...planOptions];
  }, [dashboard?.variableCategories, dashboard?.fixedPlans]);

  const currentMonthLabel = useMemo(
    () =>
      new Intl.DateTimeFormat("en-US", {
        month: "long",
        year: "numeric",
      }).format(new Date()),
    []
  );



  return (
    <div className="fade-in space-y-8">
      <header className="row">
        <h1 className="text-xl font-bold">Records</h1>
        <div className="text-xs muted mt-1">
          Tip: Records defaults to This month ({currentMonthLabel}).
        </div>
      </header>

      <div className="topnav p-3 rounded-xl sticky top-14 z-10" style={{ backdropFilter: "blur(8px)" }}>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <input
            className="input w-full sm:w-56"
            placeholder="Search category, note, amount, or date..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />

          <div className="flex flex-wrap gap-2 border rounded-xl p-1 bg-[--color-panel] w-full sm:w-auto">
            <FilterToggle
              label="All"
              active={typeFilter === "all"}
              onClick={() => {
                setTypeFilter("all");
                setPage(1);
              }}
            />
            <FilterToggle
              label="Variable"
              active={typeFilter === "variable"}
              onClick={() => {
                setTypeFilter("variable");
                setPage(1);
              }}
            />
            <FilterToggle
              label="Fixed"
              active={typeFilter === "fixed"}
              onClick={() => {
                setTypeFilter("fixed");
                setPage(1);
              }}
            />
          </div>

          <select
            className="input w-full sm:w-auto"
            value={catFilter}
            onChange={(e) => {
              setCatFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All categories & plans…</option>
            {catOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </select>

          <select
            className="input w-full sm:w-auto"
            value={dateFilter}
            onChange={(e) => {
              setDateFilter(e.target.value as typeof dateFilter);
              setPage(1);
            }}
          >
            <option value="month">This month</option>
            <option value="30">Last 30 days</option>
            <option value="all">All time</option>
          </select>
        </div>
      </div>

      {txQuery.isLoading ? (
        <Skeleton className="h-48" />
      ) : (
        <>
          <div className="hidden md:block card overflow-hidden">
            <table className="w-full">
              <thead>
                <tr className="border-b">
                  <th className="text-left py-3 px-4 muted text-xs font-semibold uppercase tracking-wide">Date</th>
                  <th className="text-left py-3 px-4 muted text-xs font-semibold uppercase tracking-wide">Type</th>
                  <th className="text-left py-3 px-4 muted text-xs font-semibold uppercase tracking-wide">Category</th>
                  <th className="text-left py-3 px-4 muted text-xs font-semibold uppercase tracking-wide">Note</th>
                  <th className="text-right py-3 px-4 muted text-xs font-semibold uppercase tracking-wide">Amount</th>
                </tr>
              </thead>
              <tbody>
                {transactions.map((t) => (
                  <tr key={t.id} className="border-t transition-colors hover:bg-[--color-panel-hover]">
                    <td className="py-3 px-4">{formatDate(t.occurredAt, userTimezone)}</td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center gap-2 text-sm muted">
                        <span
                          className="inline-block w-2 h-2 rounded-full"
                          style={{
                            background:
                              t.kind === "variable_spend"
                                ? "var(--color-accent)"
                                : "var(--color-ink)",
                          }}
                        ></span>
                        {prettyKind(t.kind)}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-medium">{t.categoryName ?? t.planName ?? "–"}</td>
                    <td className="py-3 px-4 muted">
                      <span className="block max-w-[26rem] truncate" title={t.note ?? undefined}>
                        {t.note ?? "–"}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-semibold">
                      <Money cents={t.amountCents} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {total > limit && (
              <Pagination page={page} limit={limit} total={total} onPage={setPage} />
            )}
          </div>

          <div className="md:hidden space-y-3 fade-in">
            {transactions.map((t) => (
              <div key={t.id} className="rounded-xl border bg-[--color-panel] p-4 shadow-sm stack">
                <div className="row">
                  <div className="stack">
                    <span className="font-semibold">{t.categoryName ?? t.planName ?? "–"}</span>
                    <span className="row gap-2 text-sm muted">
                      <span
                        className="inline-block w-2 h-2 rounded-full"
                        style={{
                          background:
                            t.kind === "variable_spend"
                              ? "var(--color-accent)"
                              : "var(--color-ink)",
                        }}
                      ></span>
                      {prettyKind(t.kind)} · {formatDate(t.occurredAt, userTimezone)}
                    </span>
                  </div>
                  <div className="ml-auto text-right">
                    <Money cents={t.amountCents} />
                  </div>
                </div>
                {t.note && (
                  <div className="row mt-2">
                    <span className="muted text-sm">Note: {t.note}</span>
                  </div>
                )}
              </div>
            ))}
            {total > limit && (
              <Pagination page={page} limit={limit} total={total} onPage={setPage} />
            )}
          </div>
        </>
      )}
    </div>
  );
}

function FilterToggle({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={"nav-link text-sm " + (active ? "nav-link-active font-semibold" : "")}
    >
      {label}
    </button>
  );
}



function prettyKind(kind: string) {
  if (kind === "variable_spend") return "Variable Spend";
  if (kind === "fixed_payment") return "Fixed Payment";
  return kind;
}

function formatDate(iso: string, userTimezone: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: userTimezone,
  }).format(new Date(iso));
}
