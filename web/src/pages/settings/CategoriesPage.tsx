import { useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import { useDashboard } from "../../hooks/useDashboard";
import { Money } from "../../components/ui";
import SettingsNav from "./_SettingsNav";
import { useCategories, useCreateCategory, useUpdateCategory, useDeleteCategory } from "../../hooks/useCategories";
import { useToast } from "../../components/Toast";

type Row = { id: number; name: string; percent: number; priority: number; isSavings: boolean; balanceCents: number };

function SumBadge({ total }: { total: number }) {
  const ok = total === 100;
  return (
    <div className={`badge ${ok ? "" : ""}`}>
      Total: {total}%
    </div>
  );
}

export default function SettingsCategoriesPage() {
  const { data, isLoading, error, refetch, isFetching } = useDashboard();
  const cats: Row[] = useCategories();
  const createM = useCreateCategory();
  const updateM = useUpdateCategory();
  const deleteM = useDeleteCategory();
  const { push } = useToast();

  const total = useMemo(() => cats.reduce((s, c) => s + c.percent, 0), [cats]);

  // Add form state
  const [name, setName] = useState("");
  const [percent, setPercent] = useState("");
  const [priority, setPriority] = useState("");
  const [isSavings, setIsSavings] = useState(false);

  const addDisabled = !name || !percent || !priority || Number(percent) < 0 || Number(percent) > 100;

  const onAdd = (e: FormEvent) => {
    e.preventDefault();
    const body = {
      name: name.trim(),
      percent: Math.max(0, Math.min(100, Math.floor(Number(percent) || 0))),
      priority: Math.max(0, Math.floor(Number(priority) || 0)),
      isSavings
    };
    createM.mutate(body, {
      onSuccess: () => {
        push("ok", "Category created");
        setName(""); setPercent(""); setPriority(""); setIsSavings(false);
      },
      onError: (err: any) => push("err", err?.message ?? "Create failed")
    });
  };

  const onEdit = (id: number, patch: Partial<Row>) => {
    updateM.mutate({ id, body: patch }, {
      onError: (err: any) => push("err", err?.message ?? "Update failed")
    });
  };

  const onDelete = (id: number) => {
    deleteM.mutate(id, {
      onSuccess: () => push("ok", "Category deleted"),
      onError: (err: any) => push("err", err?.message ?? "Delete failed")
    });
  };

  if (isLoading) return <div className="card max-w-2xl"><SettingsNav/><div className="muted">Loading…</div></div>;
  if (error || !data) {
    return (
      <div className="card max-w-2xl">
        <SettingsNav/>
        <p className="mb-3">Couldn’t load categories.</p>
        <button className="btn" onClick={() => refetch()} disabled={isFetching}>{isFetching ? "Retrying…" : "Retry"}</button>
      </div>
    );
  }

  return (
    <div className="grid gap-4 max-w-5xl">
      <section className="card">
        <SettingsNav/>

        {/* Add form */}
        <form onSubmit={onAdd} className="row gap-2 mb-4 flex-wrap">
          <input className="input w-44" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <input className="input w-28" placeholder="%"
                 type="number" min={0} max={100} value={percent} onChange={(e) => setPercent(e.target.value)} />
          <input className="input w-28" placeholder="Priority"
                 type="number" min={0} value={priority} onChange={(e) => setPriority(e.target.value)} />
          <label className="row">
            <input type="checkbox" checked={isSavings} onChange={(e) => setIsSavings(e.target.checked)} />
            <span className="muted text-sm">Savings</span>
          </label>
          <button className="btn" disabled={addDisabled || createM.isPending}>Add</button>
          <div className="ml-auto"><SumBadge total={total} /></div>
        </form>

        {cats.length === 0 ? (
          <div className="muted text-sm">No categories yet.</div>
        ) : (
          <table className="table">
            <thead><tr><th>Name</th><th>%</th><th>Priority</th><th>Savings</th><th>Balance</th><th></th></tr></thead>
            <tbody>
              {cats
                .slice()
                .sort((a, b) => (a.priority - b.priority) || a.name.localeCompare(b.name))
                .map(c => (
                <tr key={c.id}>
                  <td className="rounded-l-[--radius-xl] px-3 py-2">
                    <InlineEditText value={c.name} onChange={(v) => onEdit(c.id, { name: v })} />
                  </td>
                  <td className="px-3 py-2">
                    <InlineEditNumber value={c.percent} min={0} max={100} onChange={(v) => onEdit(c.id, { percent: v })} />
                  </td>
                  <td className="px-3 py-2">
                    <InlineEditNumber value={c.priority} min={0} onChange={(v) => onEdit(c.id, { priority: v })} />
                  </td>
                  <td className="px-3 py-2">
                    <InlineEditCheckbox checked={c.isSavings} onChange={(v) => onEdit(c.id, { isSavings: v })} />
                  </td>
                  <td className="px-3 py-2"><Money cents={c.balanceCents} /></td>
                  <td className="rounded-r-[--radius-xl] px-3 py-2">
                    <button className="btn" type="button" onClick={() => onDelete(c.id)} disabled={deleteM.isPending}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {/* Guard if total != 100 */}
        {total !== 100 && (
          <div className="toast-err mt-3">
            Percents must sum to <strong>100%</strong> for allocations. Current total: {total}%.
          </div>
        )}
      </section>
    </div>
  );
}

/* --- tiny inline editors --- */
function InlineEditText({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [v, setV] = useState(value);
  const [editing, setEditing] = useState(false);
  const commit = () => { if (v !== value) onChange(v.trim()); setEditing(false); };
  return editing ? (
    <input className="input" value={v} onChange={(e) => setV(e.target.value)}
           onBlur={commit} onKeyDown={(e) => e.key === "Enter" && commit()} autoFocus />
  ) : (
    <button type="button" className="link" onClick={() => setEditing(true)}>{value}</button>
  );
}

function InlineEditNumber({ value, onChange, min=0, max=Number.MAX_SAFE_INTEGER }:
  { value: number; onChange: (v: number) => void; min?: number; max?: number; }) {
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState(String(value));
  const commit = () => {
    const n = Math.max(min, Math.min(max, Math.floor(Number(v) || 0)));
    if (n !== value) onChange(n);
    setEditing(false);
  };
  return editing ? (
    <input className="input w-24" value={v} onChange={(e) => setV(e.target.value)}
           onBlur={commit} onKeyDown={(e) => e.key === "Enter" && commit()} autoFocus />
  ) : (
    <button type="button" className="link" onClick={() => setEditing(true)}>{value}</button>
  );
}

function InlineEditCheckbox({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="row">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="muted text-sm">{checked ? "Yes" : "No"}</span>
    </label>
  );
}