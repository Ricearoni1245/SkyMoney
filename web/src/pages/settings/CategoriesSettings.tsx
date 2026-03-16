// web/src/pages/settings/CategoriesSettings.tsx
import {
  forwardRef,
  useImperativeHandle,
  useMemo,
  useState,
  useEffect,
  useCallback,
  type FormEvent,
} from "react";
import type React from "react";
import { Link } from "react-router-dom";
import { DndContext, closestCenter, type DragEndEvent } from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useDashboard } from "../../hooks/useDashboard";
import { Money } from "../../components/ui";
import { useToast } from "../../components/Toast";
import { categoriesApi } from "../../api/categories";

type Row = {
  id: string;
  name: string;
  percent: number;
  priority: number;
  isSavings: boolean;
  balanceCents: number;
};

type LocalRow = Row & { _isNew?: boolean; _isDeleted?: boolean };

const MIN_SAVINGS_PERCENT = 20;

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

interface CategoriesSettingsProps {
  onDirtyChange?: (dirty: boolean) => void;
}

export type CategoriesSettingsHandle = {
  save: () => Promise<boolean>;
};

function CategoriesSettingsInner(
  { onDirtyChange }: CategoriesSettingsProps,
  ref: React.ForwardedRef<CategoriesSettingsHandle>
) {
  const { data, isLoading, error, refetch, isFetching } = useDashboard();
  const serverCats = (data?.variableCategories ?? []) as Row[];

  const { push } = useToast();
  const normalizeName = useCallback((value: string) => value.trim().toLowerCase(), []);
  const recalcBalances = useCallback((rows: LocalRow[]) => {
    const active = rows.filter((c) => !c._isDeleted);
    if (active.length === 0) return rows;

    const totalBalance = active.reduce((sum, c) => sum + (c.balanceCents ?? 0), 0);
    const percentTotal = active.reduce((sum, c) => sum + (c.percent || 0), 0);
    if (totalBalance <= 0 || percentTotal <= 0) return rows;

    const targets = active.map((cat) => {
      const raw = (totalBalance * cat.percent) / percentTotal;
      const floored = Math.floor(raw);
      return { id: cat.id, target: floored, frac: raw - floored };
    });

    let remainder = totalBalance - targets.reduce((sum, t) => sum + t.target, 0);
    targets
      .slice()
      .sort((a, b) => b.frac - a.frac)
      .forEach((t) => {
        if (remainder > 0) {
          t.target += 1;
          remainder -= 1;
        }
      });

    const targetById = new Map(targets.map((t) => [t.id, t.target]));
    return rows.map((cat) =>
      cat._isDeleted ? cat : { ...cat, balanceCents: targetById.get(cat.id) ?? cat.balanceCents }
    );
  }, []);

  // Local editable state
  const [localCats, setLocalCats] = useState<LocalRow[]>([]);
  const [initialized, setInitialized] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Initialize local state from server once
  useEffect(() => {
    if (!initialized && serverCats && serverCats.length > 0) {
      setLocalCats(serverCats.map((c) => ({ ...c })));
      setInitialized(true);
    }
  }, [serverCats, initialized]);

  const resetToServer = useCallback(() => {
    setLocalCats((serverCats ?? []).map((c) => ({ ...c })));
    setInitialized(true);
  }, [serverCats]);

  const activeCats = useMemo(
    () => localCats.filter((c) => !c._isDeleted),
    [localCats]
  );

  const total = useMemo(
    () => activeCats.reduce((s, c) => s + c.percent, 0),
    [activeCats]
  );

  const savingsCount = useMemo(
    () => activeCats.filter((c) => c.isSavings).length,
    [activeCats]
  );
  const savingsTotal = useMemo(
    () => activeCats.reduce((sum, c) => sum + (c.isSavings ? c.percent : 0), 0),
    [activeCats]
  );

  const duplicateNames = useMemo(() => {
    const counts = new Map<string, number>();
    activeCats.forEach((c) => {
      const key = normalizeName(c.name);
      if (!key) return;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    });
    return Array.from(counts.entries())
      .filter(([, count]) => count > 1)
      .map(([name]) => name);
  }, [activeCats, normalizeName]);

  const hasChanges = useMemo(() => {
    if (localCats.length === 0) return false;

    if (localCats.some((c) => c._isNew || c._isDeleted)) return true;

    for (const local of localCats) {
      if (local._isNew || local._isDeleted) continue;
      const server = serverCats.find((s) => s.id === local.id);
      if (!server) return true;

      if (
        local.name !== server.name ||
        local.percent !== server.percent ||
        local.priority !== server.priority ||
        local.isSavings !== server.isSavings
      ) {
        return true;
      }
    }

    for (const server of serverCats) {
      if (!localCats.find((l) => l.id === server.id)) return true;
    }

    return false;
  }, [localCats, serverCats]);

  useEffect(() => {
    onDirtyChange?.(hasChanges);
  }, [hasChanges, onDirtyChange]);

  // Drag ordering
  const [order, setOrder] = useState<string[]>([]);
  useEffect(() => {
    const sorted = activeCats
      .slice()
      .sort((a, b) => a.priority - b.priority || a.name.localeCompare(b.name));
    const next = sorted.map((c) => c.id);

    if (order.length !== next.length || next.some((id, i) => order[i] !== id)) {
      setOrder(next);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCats.map((c) => c.id).join("|")]);

  // Add form state
  const [name, setName] = useState("");
  const [percent, setPercent] = useState("");
  const [priority, setPriority] = useState("");
  const [isSavings, setIsSavings] = useState(false);

  const parsedPercent = Math.max(0, Math.floor(Number(percent) || 0));
  const parsedPriority = Math.max(0, Math.floor(Number(priority) || 0));
  const addDisabled = !name.trim() || parsedPercent <= 0 || parsedPercent > 100;

  const onAdd = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const normalized = normalizeName(name);
    if (activeCats.some((c) => normalizeName(c.name) === normalized)) {
      push("err", `Expense name '${normalized}' already exists`);
      return;
    }

    const tempId = `temp_${Date.now()}`;
    const newCat: LocalRow = {
      id: tempId,
      name: normalized,
      percent: parsedPercent,
      priority: parsedPriority || activeCats.length + 1,
      isSavings,
      balanceCents: 0,
      _isNew: true,
    };

    setLocalCats((prev) => recalcBalances([...prev, newCat]));
    setName("");
    setPercent("");
    setPriority("");
    setIsSavings(false);
  };

  const onEdit = (id: string, patch: Partial<LocalRow>) => {
    setLocalCats((prev) =>
      prev.map((c) => {
        if (c.id !== id) return c;
        const updated = {
          ...c,
          ...patch,
          ...(patch.name !== undefined ? { name: normalizeName(patch.name) } : {}),
        };

        if (patch.percent !== undefined) {
          updated.percent = Math.max(
            0,
            Math.min(100, Math.floor(patch.percent))
          );
        }
        if (patch.priority !== undefined) {
          updated.priority = Math.max(0, Math.floor(patch.priority));
        }
        return updated;
      })
    );
  };

  const onDelete = (id: string) => {
    setLocalCats((prev) =>
      prev
        .map((c) => (c.id === id ? { ...c, _isDeleted: true } : c))
        .filter((c) => !(c._isNew && c._isDeleted))
    );
  };

  const onDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    setOrder((prev) => {
      const oldIndex = prev.indexOf(String(active.id));
      const newIndex = prev.indexOf(String(over.id));
      const next = arrayMove(prev, oldIndex, newIndex);

      const updates = onDragOrderApply(next);
      setLocalCats((prevCats) =>
        prevCats.map((c) => {
          const update = updates.find((u) => u.id === c.id);
          if (update && c.priority !== update.priority) {
            return { ...c, priority: update.priority };
          }
          return c;
        })
      );

      return next;
    });
  };

  const onCancel = () => {
    resetToServer();
    push("ok", "Changes discarded");
  };

  const onSave = useCallback(async (): Promise<boolean> => {
    const normalizedPriorityOrder = activeCats
      .slice()
      .sort((a, b) => a.priority - b.priority || a.name.localeCompare(b.name))
      .map((cat, index) => ({ id: cat.id, priority: index + 1 }));
    const priorityById = new Map(
      normalizedPriorityOrder.map((item) => [item.id, item.priority])
    );
    const normalizedCats = localCats.map((cat) =>
      cat._isDeleted ? cat : { ...cat, priority: priorityById.get(cat.id) ?? cat.priority }
    );

    if (duplicateNames.length > 0) {
      push("err", `Duplicate expense names: ${duplicateNames.join(", ")}`);
      return false;
    }
    if (total !== 100) {
      push("err", `Percentages must sum to 100% (currently ${total}%)`);
      return false;
    }
    if (savingsCount === 0) {
      push("err", "You must have at least one Savings expense");
      return false;
    }
    if (savingsTotal < MIN_SAVINGS_PERCENT) {
      push(
        "err",
        `Savings must total at least ${MIN_SAVINGS_PERCENT}% (currently ${savingsTotal}%)`
      );
      return false;
    }

    setIsSaving(true);
    try {
      const hasNew = normalizedCats.some((c) => c._isNew && !c._isDeleted);

      // Deletes
      const toDelete = normalizedCats.filter((c) => c._isDeleted && !c._isNew);
      for (const cat of toDelete) {
        await categoriesApi.delete(cat.id);
      }

      const toUpdate = normalizedCats.filter((c) => !c._isNew && !c._isDeleted);
      const updateOps: Array<{
        id: string;
        patch: Partial<Row>;
        percentDelta: number;
      }> = [];
      for (const local of toUpdate) {
        const server = serverCats.find((s) => s.id === local.id);
        if (!server) continue;

        const patch: Partial<Row> = {};
        if (local.name !== server.name) patch.name = normalizeName(local.name);
        if (local.percent !== server.percent) patch.percent = local.percent;
        if (local.priority !== server.priority) patch.priority = local.priority;
        if (local.isSavings !== server.isSavings)
          patch.isSavings = local.isSavings;

        if (Object.keys(patch).length > 0) {
          updateOps.push({
            id: local.id,
            patch,
            // Apply percent decreases first to avoid temporary >100 totals on server.
            percentDelta: local.percent - server.percent,
          });
        }
      }

      const preCreateUpdates = updateOps.filter((op) => op.percentDelta < 0);
      const postCreateUpdates = updateOps.filter((op) => op.percentDelta >= 0);

      for (const op of preCreateUpdates) {
        await categoriesApi.update(op.id, op.patch);
      }

      // Creates
      const toCreate = normalizedCats.filter((c) => c._isNew && !c._isDeleted);
      for (const cat of toCreate) {
        await categoriesApi.create({
          name: normalizeName(cat.name),
          percent: cat.percent,
          priority: cat.priority,
          isSavings: cat.isSavings,
        });
      }

      for (const op of postCreateUpdates) {
        await categoriesApi.update(op.id, op.patch);
      }

      if (hasNew) {
        try {
          await categoriesApi.rebalance();
        } catch (err: any) {
          push("err", err?.message ?? "Failed to rebalance expenses");
        }
      }

      push("ok", "Expenses saved successfully");
      const refreshed = await refetch();
      const nextCats =
        (refreshed.data?.variableCategories ?? serverCats) as Row[];
      setLocalCats(nextCats.map((c) => ({ ...c })));
      setInitialized(true);
      return true;
    } catch (err: any) {
      push("err", err?.message ?? "Save failed");
      return false;
    } finally {
      setIsSaving(false);
    }
  }, [
    total,
    savingsCount,
    localCats,
    serverCats,
    refetch,
    resetToServer,
    push,
  ]);

  useImperativeHandle(ref, () => ({ save: onSave }), [onSave]);

  if (isLoading) return <div className="muted">Loading expenses...</div>;

  if (error || !data) {
    return (
      <div>
        <p className="mb-3">Couldn't load expenses.</p>
        <button className="btn" onClick={() => refetch()} disabled={isFetching}>
          {isFetching ? "Retrying…" : "Retry"}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h2 className="text-lg font-semibold">Expense Categories</h2>
          <div className="flex items-center gap-3">
            <Link className="btn" to="/rebalance">
              Rebalance pool
            </Link>
            {hasChanges && (
              <span className="text-xs text-amber-400">Unsaved changes</span>
            )}
          </div>
        </div>
        <p className="text-sm muted">
          Decide how every dollar is divided. Percentages must always add up to
          100%.
        </p>
      </header>

      <form onSubmit={onAdd} className="settings-add-form">
        <input
          className="input"
          placeholder="Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <input
          className="input"
          placeholder="%"
          type="number"
          min={0}
          max={100}
          value={percent}
          onChange={(e) => setPercent(e.target.value)}
        />
        <label className="settings-checkbox-label">
          <input
            type="checkbox"
            checked={isSavings}
            onChange={(e) => setIsSavings(e.target.checked)}
          />
          <span>Savings</span>
        </label>
        <button className="btn" type="submit" disabled={addDisabled}>
          Add
        </button>
      </form>

      <div className="flex justify-end">
        <SumBadge total={total} />
      </div>

      {activeCats.length === 0 ? (
        <div className="muted text-sm">No expenses yet.</div>
      ) : (
        <DndContext collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={order} strategy={verticalListSortingStrategy}>
            <div className="settings-category-list">
              {order
                .map((id) => activeCats.find((c) => c.id === id))
                .filter(Boolean)
                .map((c) => (
                  <SortableRow key={c!.id} id={c!.id}>
                    {(dragListeners: any) => (
                      <div className={`settings-category-row ${c!.isSavings ? 'savings' : ''}`}>
                        <div className="settings-category-main">
                          <span
                            {...dragListeners}
                            className="settings-drag-handle"
                          >
                            ⋮⋮
                          </span>
                          <div className="settings-category-info">
                            <div className="settings-category-name">
                              <InlineEditText
                                value={c!.name}
                                onChange={(v) => onEdit(c!.id, { name: v })}
                              />
                              {c!._isNew && (
                                <span className="badge text-[10px] bg-blue-500/10 text-blue-200 border border-blue-500/40">
                                  New
                                </span>
                              )}
                              {c!.isSavings && (
                                <span className="badge text-[10px] bg-emerald-500/10 text-emerald-200 border border-emerald-500/40">
                                  Savings
                                </span>
                              )}
                            </div>
                            <div className="settings-category-balance">
                              <Money cents={c!.balanceCents ?? 0} />
                            </div>
                          </div>
                          <div className="settings-category-percent">
                            <InlineEditNumber
                              value={c!.percent}
                              min={0}
                              max={100}
                              onChange={(v) => onEdit(c!.id, { percent: v })}
                            />
                            <span className="text-xs muted">%</span>
                          </div>
                        </div>
                        <div className="settings-category-actions">
                          <label className="settings-checkbox-label small">
                            <input
                              type="checkbox"
                              checked={c!.isSavings}
                              onChange={(e) => onEdit(c!.id, { isSavings: e.target.checked })}
                            />
                            <span>Savings</span>
                          </label>
                          <button
                            className="btn btn-sm btn-danger"
                            type="button"
                            onClick={() => onDelete(c!.id)}
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    )}
                  </SortableRow>
                ))}
            </div>
          </SortableContext>
        </DndContext>
      )}

      {hasChanges && (
        <div className="flex gap-3 pt-4 border-t border-[--color-border]">
          <button
            className="btn btn-primary"
            onClick={() => void onSave()}
            disabled={isSaving}
          >
            {isSaving ? "Saving..." : "Save Changes"}
          </button>
          <button className="btn" onClick={onCancel} disabled={isSaving}>
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}

const CategoriesSettings = forwardRef(CategoriesSettingsInner);
export default CategoriesSettings;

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
    const next = v.trim();
    if (next !== value) onChange(next);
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
    const n = Math.max(min, Math.min(max, Math.floor(Number(v) || 0)));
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
    <button type="button" className="link" onClick={() => setEditing(true)}>
      {value}
    </button>
  );
}

function SortableRow({
  id,
  children,
}: {
  id: string;
  children: (dragListeners: any) => React.ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition } =
    useSortable({ id });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  } as React.CSSProperties;
  return (
    <div ref={setNodeRef} style={style} {...attributes}>
      {children(listeners)}
    </div>
  );
}

function onDragOrderApply(ids: string[]) {
  return ids.map((id, idx) => ({ id, priority: idx + 1 }));
}
