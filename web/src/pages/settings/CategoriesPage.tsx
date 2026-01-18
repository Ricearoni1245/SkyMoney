// web/src/pages/settings/CategoriesPage.tsx
import { useMemo, useState, useEffect, type FormEvent } from "react";
import {
  DndContext,
  closestCenter,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useDashboard } from "../../hooks/useDashboard";
import { Money } from "../../components/ui";
import SettingsNav from "./_SettingsNav";
import {
  useCategories,
  useCreateCategory,
  useUpdateCategory,
  useDeleteCategory,
} from "../../hooks/useCategories";
import { useToast } from "../../components/Toast";

type Row = {
  id: string;
  name: string;
  percent: number;
  priority: number;
  isSavings: boolean;
  balanceCents: number;
};

function SumBadge({ total }: { total: number }) {
  const tone =
    total === 100
      ? "bg-emerald-500/10 text-emerald-200 border border-emerald-500/40"
      : total < 100
      ? "bg-amber-500/10 text-amber-100 border border-amber-500/30"
      : "bg-red-500/10 text-red-100 border border-red-500/40";
  const label = total === 100 ? "Perfect" : total < 100 ? "Under" : "Over";
  return (
    <div className={`badge ${tone}`}>
      {label}: {total}%
    </div>
  );
}

export default function SettingsCategoriesPage() {
  const { data, isLoading, error, refetch, isFetching } = useDashboard();
  const cats = useCategories() as Row[];
  const createM = useCreateCategory();
  const updateM = useUpdateCategory();
  const deleteM = useDeleteCategory();
  const { push } = useToast();
  const normalizeName = (value: string) => value.trim().toLowerCase();
  const MIN_SAVINGS_PERCENT = 20;

  const total = useMemo(
    () => cats.reduce((s, c) => s + c.percent, 0),
    [cats],
  );
  const savingsTotal = useMemo(
    () => cats.reduce((sum, c) => sum + (c.isSavings ? c.percent : 0), 0),
    [cats]
  );
  const remainingPercent = Math.max(0, 100 - total);

  // Drag ordering state (initially from priority)
  const [order, setOrder] = useState<string[]>([]);
  useEffect(() => {
    const sorted = cats
      .slice()
      .sort(
        (a, b) =>
          a.priority - b.priority || a.name.localeCompare(b.name),
      );
    const next = sorted.map((c) => c.id);
    // Reset order when cats change in length or ids
    if (
      order.length !== next.length ||
      next.some((id, i) => order[i] !== id)
    ) {
      setOrder(next);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cats.map((c) => c.id).join("|")]);

  // Add form state
  const [name, setName] = useState("");
  const [percent, setPercent] = useState("");
  const [priority, setPriority] = useState("");
  const [isSavings, setIsSavings] = useState(false);

  const parsedPercent = Math.max(0, Math.floor(Number(percent) || 0));
  const parsedPriority = Math.max(0, Math.floor(Number(priority) || 0));
  const addDisabled =
    !name.trim() ||
    parsedPercent <= 0 ||
    parsedPercent > 100 ||
    parsedPercent > remainingPercent ||
    createM.isPending;

  const onAdd = (e: FormEvent) => {
    e.preventDefault();
    const normalizedName = normalizeName(name);
    if (cats.some((c) => normalizeName(c.name) === normalizedName)) {
      push("err", `Expense name '${normalizedName}' already exists`);
      return;
    }
    const body = {
      name: normalizedName,
      percent: parsedPercent,
      priority: parsedPriority,
      isSavings,
    };
    if (!body.name) return;
    if (body.percent > remainingPercent) {
      push("err", `Only ${remainingPercent}% is available right now.`);
      return;
    }
    const nextTotal = total + body.percent;
    const nextSavingsTotal = savingsTotal + (body.isSavings ? body.percent : 0);
    if (nextTotal === 100 && nextSavingsTotal < MIN_SAVINGS_PERCENT) {
      push(
        "err",
        `Savings must total at least ${MIN_SAVINGS_PERCENT}% (currently ${nextSavingsTotal}%)`
      );
      return;
    }
    createM.mutate(body, {
      onSuccess: () => {
        push("ok", "Expense created");
        setName("");
        setPercent("");
        setPriority("");
        setIsSavings(false);
      },
      onError: (err: any) =>
        push("err", err?.message ?? "Create failed"),
    });
  };

  const onEdit = (id: string, patch: Partial<Row>) => {
    if (patch.name !== undefined) {
      const normalizedName = normalizeName(patch.name);
      if (
        cats.some((c) => c.id !== id && normalizeName(c.name) === normalizedName)
      ) {
        push("err", `Expense name '${normalizedName}' already exists`);
        return;
      }
      patch.name = normalizedName;
    }
    if (patch.percent !== undefined) {
      const current = cats.find((c) => c.id === id);
      if (!current) return;
      const sanitized = Math.max(
        0,
        Math.min(100, Math.floor(patch.percent)),
      );
      const nextTotal = total - current.percent + sanitized;
      if (nextTotal > 100) {
        push("err", `Updating this would push totals to ${nextTotal}%.`);
        return;
      }
      patch.percent = sanitized;
    }
    if (patch.priority !== undefined) {
      patch.priority = Math.max(0, Math.floor(patch.priority));
    }
    if (patch.isSavings !== undefined || patch.percent !== undefined) {
      const current = cats.find((c) => c.id === id);
      if (!current) return;
      const nextPercent = patch.percent ?? current.percent;
      const wasSavings = current.isSavings ? current.percent : 0;
      const nextIsSavings = patch.isSavings ?? current.isSavings;
      const nextSavings = nextIsSavings ? nextPercent : 0;
      const nextTotal =
        total - current.percent + (patch.percent ?? current.percent);
      const nextSavingsTotal =
        savingsTotal - wasSavings + nextSavings;
      if (nextTotal === 100 && nextSavingsTotal < MIN_SAVINGS_PERCENT) {
        push(
          "err",
          `Savings must total at least ${MIN_SAVINGS_PERCENT}% (currently ${nextSavingsTotal}%)`
        );
        return;
      }
    }
    updateM.mutate(
      { id, body: patch },
      {
        onError: (err: any) =>
          push("err", err?.message ?? "Update failed"),
      },
    );
  };

  const onDelete = (id: string) => {
    deleteM.mutate(id, {
      onSuccess: () => push("ok", "Expense deleted"),
      onError: (err: any) =>
        push("err", err?.message ?? "Delete failed"),
    });
  };

  const onDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setOrder((prev) => {
      const oldIndex = prev.indexOf(String(active.id));
      const newIndex = prev.indexOf(String(over.id));
      const next = arrayMove(prev, oldIndex, newIndex);
      // Apply new priorities to server (only changed ones)
      const updates = onDragOrderApply(next);
      updates.forEach(({ id, priority }) => {
        const existing = cats.find((c) => c.id === id);
        if (existing && existing.priority !== priority) {
          updateM.mutate({ id, body: { priority } });
        }
      });
      return next;
    });
  };

  if (isLoading)
    return (
      <div className="card max-w-2xl">
        <SettingsNav />
        <div className="muted">Loading…</div>
      </div>
    );
  if (error || !data) {
    return (
      <div className="card max-w-2xl">
        <SettingsNav />
        <p className="mb-3">Couldn't load expenses.</p>
        <button
          className="btn"
          onClick={() => refetch()}
          disabled={isFetching}
        >
          {isFetching ? "Retrying…" : "Retry"}
        </button>
      </div>
    );
  }

  return (
    <div className="grid gap-4 max-w-5xl">
      <section className="card">
        <SettingsNav />

        <header className="mb-4 space-y-1">
          <h1 className="text-lg font-semibold">Expenses</h1>
          <p className="text-sm muted">
            Decide how every dollar is divided. Percentages must always
            add up to 100%.
          </p>
        </header>

        {/* Add form */}
        <form
          onSubmit={onAdd}
          className="row gap-2 mb-4 flex-wrap items-end"
        >
          <input
            className="input w-full sm:w-44"
            placeholder="Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <input
            className="input w-full sm:w-28"
            placeholder="%"
            type="number"
            min={0}
            max={100}
            value={percent}
            onChange={(e) => setPercent(e.target.value)}
          />
          <input
            className="input w-full sm:w-28"
            placeholder="Priority"
            type="number"
            min={0}
            value={priority}
            onChange={(e) => setPriority(e.target.value)}
          />
          <label className="row w-full sm:w-auto">
            <input
              type="checkbox"
              checked={isSavings}
              onChange={(e) => setIsSavings(e.target.checked)}
            />
            <span className="muted text-sm">Savings</span>
          </label>
          <button
            className="btn w-full sm:w-auto"
            disabled={addDisabled || createM.isPending}
          >
            Add
          </button>
          <div className="ml-auto text-right">
            <SumBadge total={total} />
          </div>
        </form>

        {cats.length === 0 ? (
          <div className="muted text-sm mt-4">
            No expenses yet.
          </div>
        ) : (
          <DndContext
            collisionDetection={closestCenter}
            onDragEnd={onDragEnd}
          >
            <table className="table mt-4">
              <thead>
                <tr>
                  <th></th>
                  <th>Name</th>
                  <th>%</th>
                  <th>Priority</th>
                  <th>Savings</th>
                  <th>Balance</th>
                  <th></th>
                </tr>
              </thead>
              <SortableContext
                items={order}
                strategy={verticalListSortingStrategy}
              >
                <tbody>
                  {order
                    .map((id) => cats.find((c) => c.id === id))
                    .filter(Boolean)
                    .map((c) => (
                      <SortableTr key={c!.id} id={c!.id}>
                        <td className="px-3 py-2">
                          <span className="drag-handle inline-flex items-center justify-center w-6 h-6 rounded-full bg-[--color-panel] text-lg cursor-grab active:cursor-grabbing">
                            ⋮⋮
                          </span>
                        </td>
                        <td className="rounded-l-[--radius-xl] px-3 py-2">
                          <InlineEditText
                            value={c!.name}
                            onChange={(v) =>
                              onEdit(c!.id, { name: v })
                            }
                          />
                        </td>
                        <td className="px-3 py-2">
                          <InlineEditNumber
                            value={c!.percent}
                            min={0}
                            max={100}
                            onChange={(v) =>
                              onEdit(c!.id, { percent: v })
                            }
                          />
                        </td>
                        <td className="px-3 py-2">
                          <InlineEditNumber
                            value={c!.priority}
                            min={0}
                            onChange={(v) =>
                              onEdit(c!.id, { priority: v })
                            }
                          />
                        </td>
                        <td className="px-3 py-2">
                          <InlineEditCheckbox
                            checked={c!.isSavings}
                            onChange={(v) =>
                              onEdit(c!.id, { isSavings: v })
                            }
                          />
                          {c!.isSavings && (
                            <span className="badge ml-2 text-[10px] bg-emerald-500/10 text-emerald-200 border border-emerald-500/40">
                              Savings
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <Money cents={c!.balanceCents ?? 0} />
                        </td>
                        <td className="rounded-r-[--radius-xl] px-3 py-2">
                          <button
                            className="btn"
                            type="button"
                            onClick={() => onDelete(c!.id)}
                            disabled={deleteM.isPending}
                          >
                            Delete
                          </button>
                        </td>
                      </SortableTr>
                    ))}
                </tbody>
              </SortableContext>
            </table>
          </DndContext>
        )}

        {/* Guard if total != 100 */}
        {total !== 100 && (
          <div className="toast-err mt-3">
            Percents must sum to <strong>100%</strong> for allocations.
            Current total: {total}%.
          </div>
        )}
      </section>
    </div>
  );
}

/* --- tiny inline editors --- */
function InlineEditText({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const [v, setV] = useState(value);
  const [editing, setEditing] = useState(false);
  useEffect(() => setV(value), [value]);
  const commit = () => {
    if (v !== value) onChange(v.trim());
    setEditing(false);
  };
  return editing ? (
    <input
      className="input"
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && commit()}
      autoFocus
    />
  ) : (
    <button
      type="button"
      className="link inline-flex items-center gap-1"
      onClick={() => setEditing(true)}
    >
      <span>{value}</span>
      <span className="text-[10px] opacity-60">Edit</span>
    </button>
  );
}

function InlineEditNumber({
  value,
  onChange,
  min = 0,
  max = Number.MAX_SAFE_INTEGER,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
}) {
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState(String(value));
  useEffect(() => setV(String(value)), [value]);
  const commit = () => {
    const n = Math.max(
      min,
      Math.min(max, Math.floor(Number(v) || 0)),
    );
    if (n !== value) onChange(n);
    setEditing(false);
  };
  return editing ? (
    <input
      className="input w-24 text-right"
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && commit()}
      autoFocus
    />
  ) : (
    <button
      type="button"
      className="link"
      onClick={() => setEditing(true)}
    >
      {value}
    </button>
  );
}

function InlineEditCheckbox({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="row">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="muted text-sm">
        {checked ? "Yes" : "No"}
      </span>
    </label>
  );
}

function SortableTr({
  id,
  children,
}: {
  id: string;
  children: React.ReactNode;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
  } = useSortable({ id });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  } as React.CSSProperties;
  return (
    <tr
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      className="sortable-row"
    >
      {children}
    </tr>
  );
}

function onDragOrderApply(ids: string[]) {
  return ids.map((id, idx) => ({ id, priority: idx + 1 }));
}
