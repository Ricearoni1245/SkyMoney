import { useEffect, useMemo, useState, type ChangeEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { useTransactionsQuery } from "../hooks/useTransactionsQuery";
import { Money } from "../components/ui";
import Pagination from "../components/Pagination";

type Kind = "all" | "variable_spend" | "fixed_payment";

function isoDateOnly(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const da = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${da}`;
}

export default function TransactionsPage() {
  const today = isoDateOnly(new Date());
  const [sp, setSp] = useSearchParams();

  // init from URL
  const initKind = (sp.get("kind") as Kind) || "all";
  const initQ = sp.get("q") || "";
  const initFrom = sp.get("from") || "";
  const initTo = sp.get("to") || today;
  const initPage = Math.max(1, Number(sp.get("page") || 1));

  const [kind, setKind] = useState<Kind>(initKind);
  const [qRaw, setQRaw] = useState(initQ);
  const [q, setQ] = useState(initQ.trim());
  const [from, setFrom] = useState(initFrom);
  const [to, setTo] = useState(initTo);
  const [page, setPage] = useState(initPage);
  const limit = 20;

  // debounce search
  useEffect(() => {
    const id = setTimeout(() => {
      setPage(1);
      setQ(qRaw.trim());
    }, 250);
    return () => clearTimeout(id);
  }, [qRaw]);

  // write to URL on change
  useEffect(() => {
    const next = new URLSearchParams();
    if (kind !== "all") next.set("kind", kind);
    if (q) next.set("q", q);
    if (from) next.set("from", from);
    if (to) next.set("to", to);
    if (page !== 1) next.set("page", String(page));
    setSp(next, { replace: true });
  }, [kind, q, from, to, page, setSp]);

  const params = useMemo(
    () => ({
      page,
      limit,
      q: q || undefined,
      from: from || undefined,
      to: to || undefined,
      kind: kind === "all" ? undefined : kind,
    }),
    [page, limit, q, from, to, kind]
  );

  const { data, isLoading, error, refetch, isFetching } = useTransactionsQuery(params);

  const clear = () => {
    setKind("all");
    setQRaw("");
    setFrom("");
    setTo(today);
    setPage(1);
  };

  const rows = data?.items ?? [];
  const totalAmount = rows.reduce((s, r) => s + (r.amountCents ?? 0), 0);

  return (
    <div className="grid gap-4">
      <section className="card">
        <h2 className="section-title">Transactions</h2>

        {/* Filters */}
        <div className="row gap-2 flex-wrap mb-3">
          <select
            className="input w-44"
            value={kind}
            onChange={(e: ChangeEvent<HTMLSelectElement>) => {
              setKind(e.target.value as Kind);
              setPage(1);
            }}
          >
            <option value="all">All Types</option>
            <option value="variable_spend">Variable Spend</option>
            <option value="fixed_payment">Fixed Payment</option>
          </select>
          <input
            className="input w-56"
            placeholder="Search…"
            value={qRaw}
            onChange={(e) => setQRaw(e.target.value)}
          />
          <input
            className="input w-40"
            type="date"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              setPage(1);
            }}
          />
          <input
            className="input w-40"
            type="date"
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              setPage(1);
            }}
          />
          <button type="button" className="btn" onClick={clear}>
            Clear
          </button>
          <div className="badge ml-auto">
            {isFetching ? "Refreshing…" : `Showing ${rows.length}`}
          </div>
        </div>

        {/* States */}
        {isLoading && <div className="muted text-sm">Loading…</div>}
        {error && !isLoading && (
          <div className="toast-err mb-3">
            Couldn’t load transactions.{" "}
            <button className="btn ml-2" onClick={() => refetch()} disabled={isFetching}>
              {isFetching ? "Retrying…" : "Retry"}
            </button>
          </div>
        )}

        {/* Table */}
        {!isLoading && rows.length === 0 ? (
          <div className="muted text-sm">No transactions match your filters.</div>
        ) : (
          <>
            <table className="table">
              <thead>
                <tr>
                  <th>Type</th>
                  <th>Amount</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((t) => (
                  <tr key={t.id}>
                    <td className="rounded-l-[--radius-xl] px-3 py-2">{t.kind}</td>
                    <td className="px-3 py-2">
                      <Money cents={t.amountCents} />
                    </td>
                    <td className="rounded-r-[--radius-xl] px-3 py-2">
                      {new Date(t.occurredAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="row mt-2">
              <div className="muted text-sm">Page total</div>
              <div className="ml-auto font-semibold">
                <Money cents={totalAmount} />
              </div>
            </div>
            {data && (
              <Pagination page={data.page} limit={data.limit} total={data.total} onPage={setPage} />
            )}
          </>
        )}
      </section>
    </div>
  );
}
