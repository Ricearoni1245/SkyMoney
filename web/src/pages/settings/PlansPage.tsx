// web/src/pages/settings/PlansPage.tsx
import { useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import { useDashboard } from "../../hooks/useDashboard";
import SettingsNav from "./_SettingsNav";
import { useCreatePlan, useUpdatePlan, useDeletePlan } from "../../hooks/useFixedPlans";
import { Money } from "../../components/ui";
import { useToast } from "../../components/Toast";

function isoDateLocal(d: Date = new Date()) {
  const z = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  return z.toISOString().slice(0, 10);
}

function daysUntil(iso: string) {
  const today = new Date(isoDateLocal());
  const due = new Date(isoDateLocal(new Date(iso)));
  const diffMs = due.getTime() - today.getTime();
  return Math.round(diffMs / (24 * 60 * 60 * 1000));
}

function DueBadge({ dueISO }: { dueISO: string }) {
  const d = daysUntil(dueISO);
  if (d < 0) return <span className="badge" style={{ borderColor: "#7f1d1d" }}>Overdue</span>;
  if (d <= 7) return <span className="badge">Due in {d}d</span>;
  return <span className="badge" aria-hidden="true">On track</span>;
}

export default function SettingsPlansPage() {
  const { data, isLoading, error, refetch, isFetching } = useDashboard();
  const createM = useCreatePlan();
  const updateM = useUpdatePlan();
  const deleteM = useDeletePlan();
  const { push } = useToast();

  // Add form state
  const [name, setName] = useState("");
  const [total, setTotal] = useState("");
  const [funded, setFunded] = useState("");
  const [priority, setPriority] = useState("");
  const [due, setDue] = useState(isoDateLocal());

  const totals = useMemo(() => {
    if (!data) return { funded: 0, total: 0, remaining: 0 };
    const funded = data.fixedPlans.reduce((s, p) => s + p.fundedCents, 0);
    const total = data.fixedPlans.reduce((s, p) => s + p.totalCents, 0);
    return { funded, total, remaining: Math.max(0, total - funded) };
  }, [data]);

  if (isLoading) return <div className="card max-w-3xl"><SettingsNav/><div className="muted">Loading…</div></div>;
  if (error || !data) {
    return (
      <div className="card max-w-3xl">
        <SettingsNav/>
        <p className="mb-3">Couldn’t load fixed plans.</p>
        <button className="btn" onClick={() => refetch()} disabled={isFetching}>{isFetching ? "Retrying…" : "Retry"}</button>
      </div>
    );
  }

  const onAdd = (e: FormEvent) => {
    e.preventDefault();
    const totalCents = Math.max(0, Math.round((parseFloat(total || "0")) * 100));
    const fundedCents = Math.max(0, Math.round((parseFloat(funded || "0")) * 100));
    const body = {
      name: name.trim(),
      totalCents,
      fundedCents: Math.min(fundedCents, totalCents),
      priority: Math.max(0, Math.floor(Number(priority) || 0)),
      dueOn: new Date(due).toISOString(),
    };
    if (!body.name || totalCents <= 0) return;
    createM.mutate(body, {
      onSuccess: () => {
        push("ok", "Plan created");
        setName(""); setTotal(""); setFunded(""); setPriority(""); setDue(isoDateLocal());
      },
      onError: (err: any) => push("err", err?.message ?? "Create failed"),
    });
  };

  const onEdit = (id: number, patch: Partial<{ name: string; totalCents: number; fundedCents: number; priority: number; dueOn: string }>) => {
    if ("totalCents" in patch && "fundedCents" in patch && (patch.totalCents ?? 0) < (patch.fundedCents ?? 0)) {
      patch.fundedCents = patch.totalCents;
    }
    updateM.mutate({ id, body: patch }, {
      onSuccess: () => push("ok", "Plan updated"),
      onError: (err: any) => push("err", err?.message ?? "Update failed"),
    });
  };

  const onDelete = (id: number) => {
    deleteM.mutate(id, {
      onSuccess: () => push("ok", "Plan deleted"),
      onError: (err: any) => push("err", err?.message ?? "Delete failed"),
    });
  };

  return (
    <div className="grid gap-4 max-w-5xl">
      <section className="card">
        <SettingsNav/>

        {/* KPI strip */}
        <div className="grid gap-2 sm:grid-cols-3 mb-4">
          <div className="card kpi"><h3>Funded</h3><div className="val"><Money cents={totals.funded} /></div></div>
          <div className="card kpi"><h3>Total</h3><div className="val"><Money cents={totals.total} /></div></div>
          <div className="card kpi"><h3>Remaining</h3><div className="val"><Money cents={totals.remaining} /></div></div>
        </div>

        {/* Add form */}
        <form onSubmit={onAdd} className="row gap-2 mb-4 flex-wrap">
          <input className="input w-48" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <input className="input w-28" placeholder="Total $" type="number" min={0} step="0.01" value={total} onChange={(e) => setTotal(e.target.value)} />
          <input className="input w-28" placeholder="Funded $" type="number" min={0} step="0.01" value={funded} onChange={(e) => setFunded(e.target.value)} />
          <input className="input w-24" placeholder="Priority" type="number" min={0} value={priority} onChange={(e) => setPriority(e.target.value)} />
          <input className="input w-40" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          <button className="btn" disabled={!name || !total || createM.isPending}>Add</button>
        </form>

        {/* Table */}
        {data.fixedPlans.length === 0 ? (
          <div className="muted text-sm">No fixed plans yet.</div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Name</th><th>Due</th><th>Priority</th>
                <th>Funded</th><th>Total</th><th>Remaining</th><th>Status</th><th></th>
              </tr>
            </thead>
            <tbody>
              {data.fixedPlans
                .slice()
                .sort((a, b) => (a.priority - b.priority) || (new Date(a.dueOn).getTime() - new Date(b.dueOn).getTime()))
                .map(p => {
                  const remaining = Math.max(0, p.totalCents - p.fundedCents);
                  return (
                    <tr key={p.id}>
                      <td className="rounded-l-[--radius-xl] px-3 py-2">
                        <InlineEditText value={p.name} onChange={(v) => onEdit(p.id, { name: v })} />
                      </td>
                      <td className="px-3 py-2">
                        <InlineEditDate value={p.dueOn} onChange={(iso) => onEdit(p.id, { dueOn: iso })} />
                      </td>
                      <td className="px-3 py-2">
                        <InlineEditNumber value={p.priority} min={0} onChange={(n) => onEdit(p.id, { priority: n })} />
                      </td>
                      <td className="px-3 py-2">
                        <InlineEditMoney
                          valueCents={p.fundedCents}
                          onChange={(cents) => onEdit(p.id, { fundedCents: Math.max(0, Math.min(cents, p.totalCents)) })}
                        />
                      </td>
                      <td className="px-3 py-2">
                        <InlineEditMoney
                          valueCents={p.totalCents}
                          onChange={(cents) => onEdit(p.id, { totalCents: Math.max(cents, 0), fundedCents: Math.min(p.fundedCents, cents) })}
                        />
                      </td>
                      <td className="px-3 py-2"><Money cents={remaining} /></td>
                      <td className="px-3 py-2"><DueBadge dueISO={p.dueOn} /></td>
                      <td className="rounded-r-[--radius-xl] px-3 py-2">
                        <button className="btn" type="button" onClick={() => onDelete(p.id)} disabled={deleteM.isPending}>Delete</button>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

/* --- Inline editors (minimal) --- */
function InlineEditText({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState(value);
  const commit = () => { const t = v.trim(); if (t && t !== value) onChange(t); setEditing(false); };
  return editing ? (
    <input className="input" value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && commit()} autoFocus />
  ) : <button type="button" className="link" onClick={() => setEditing(true)}>{value}</button>;
}

function InlineEditNumber({ value, onChange, min=0, max=Number.MAX_SAFE_INTEGER }:
  { value: number; onChange: (v: number) => void; min?: number; max?: number }) {
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState(String(value));
  const commit = () => { const n = Math.max(min, Math.min(max, Math.floor(Number(v) || 0))); if (n !== value) onChange(n); setEditing(false); };
  return editing ? (
    <input className="input w-24" value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && commit()} autoFocus />
  ) : <button type="button" className="link" onClick={() => setEditing(true)}>{value}</button>;
}

function InlineEditMoney({ valueCents, onChange }: { valueCents: number; onChange: (cents: number) => void }) {
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState((valueCents / 100).toFixed(2));
  const commit = () => {
    const cents = Math.max(0, Math.round((parseFloat(v || "0")) * 100));
    if (cents !== valueCents) onChange(cents);
    setEditing(false);
  };
  return editing ? (
    <input className="input w-28" type="number" step="0.01" min={0} value={v} onChange={(e) => setV(e.target.value)}
           onBlur={commit} onKeyDown={(e) => e.key === "Enter" && commit()} autoFocus />
  ) : <button type="button" className="link" onClick={() => setEditing(true)}>{(valueCents/100).toFixed(2)}</button>;
}

function InlineEditDate({ value, onChange }: { value: string; onChange: (iso: string) => void }) {
  const [editing, setEditing] = useState(false);
  const local = new Date(value);
  const [v, setV] = useState(local.toISOString().slice(0, 10));
  const commit = () => { const iso = new Date(v + "T00:00:00Z").toISOString(); if (iso !== value) onChange(iso); setEditing(false); };
  return editing ? (
    <input className="input w-40" type="date" value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && commit()} autoFocus />
  ) : <button type="button" className="link" onClick={() => setEditing(true)}>{new Date(value).toLocaleDateString()}</button>;
}
