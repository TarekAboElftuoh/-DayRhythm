import React, { useEffect, useRef, useState } from 'react';
import { m } from 'framer-motion';
import { MotionMaxScope } from '../ui/MotionMaxScope';
import { Check, Pencil, Plus, Trash2 } from 'lucide-react';
import { haptic } from '../../services/hapticBridge';
import { DEFAULT_LISTS } from '../dashboard/useDayTasks';

const LONG_PRESS_MS = 480;
const DELETE_CONFIRM_MS = 3000;

export const ListStrip: React.FC<{
  lists: string[];
  counts: Record<string, number>;
  total: number;
  active: string;
  onSelect: (id: string) => void;
  onAdd: (name: string) => void;
  onRename: (from: string, to: string) => void;
  onRemove: (name: string) => void;
}> = ({ lists, counts, total, active, onSelect, onAdd, onRename, onRemove }) => {
  const [adding, setAdding] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ from: string; value: string } | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const pressRef = useRef<{ timer: number; fired: boolean } | null>(null);
  const deleteTimerRef = useRef<number | null>(null);

  const disarmDelete = () => {
    if (deleteTimerRef.current !== null) {
      window.clearTimeout(deleteTimerRef.current);
      deleteTimerRef.current = null;
    }
    setConfirmDelete(false);
  };
  const closeEdit = () => {
    disarmDelete();
    setEditError(null);
    setEditing(null);
  };
  const openEdit = (name: string) => {
    disarmDelete();
    setEditError(null);
    setEditing({ from: name, value: name });
  };

  useEffect(() => () => {
    if (pressRef.current) window.clearTimeout(pressRef.current.timer);
    if (deleteTimerRef.current !== null) window.clearTimeout(deleteTimerRef.current);
  }, []);

  const startPress = (name: string) => {
    if (DEFAULT_LISTS.includes(name)) return;
    const st = { timer: 0, fired: false };
    st.timer = window.setTimeout(() => {
      st.fired = true;
      haptic('click');
      openEdit(name);
    }, LONG_PRESS_MS);
    pressRef.current = st;
  };
  const endPress = () => { if (pressRef.current) window.clearTimeout(pressRef.current.timer); };
  const clickPill = (id: string) => {
    if (pressRef.current?.fired) { pressRef.current = null; return; }
    haptic('tick');
    onSelect(id);
  };

  const cancelledRef = useRef(false);
  const commitAdd = () => {
    if (cancelledRef.current) { cancelledRef.current = false; setAdding(null); return; }
    const n = (adding ?? '').trim();
    if (n) { onAdd(n); onSelect(n.slice(0, 24)); }
    setAdding(null);
  };
  const commitEdit = () => {
    if (!editing) return;
    const to = editing.value.trim().slice(0, 24);
    if (to) {
      if (to !== editing.from && lists.includes(to)) {
        setEditError('الاسم موجود');
        return;
      }
      onRename(editing.from, to);
      if (active === editing.from) onSelect(to);
    }
    closeEdit();
  };
  const handleDelete = () => {
    if (!editing) return;
    if (!confirmDelete) {
      haptic('tick');
      setEditError(null);
      setConfirmDelete(true);
      deleteTimerRef.current = window.setTimeout(() => {
        deleteTimerRef.current = null;
        setConfirmDelete(false);
      }, DELETE_CONFIRM_MS);
      return;
    }
    haptic('click');
    onRemove(editing.from);
    if (active === editing.from) onSelect('all');
    closeEdit();
  };

  const pill = (id: string, label: string, count: number) => {
    const on = active === id;
    const custom = !DEFAULT_LISTS.includes(id) && id !== 'all';
    return (
      <React.Fragment key={id}>
        <button
          type="button"
          onPointerDown={() => startPress(id)}
          onPointerUp={endPress}
          onPointerLeave={endPress}
          onPointerCancel={endPress}
          onClick={() => clickPill(id)}
          onContextMenu={(e) => e.preventDefault()}
          className={`relative flex min-h-[44px] shrink-0 select-none items-center gap-1.5 rounded-full px-3.5 text-xs font-medium cursor-pointer transition-colors ${on ? 'text-[var(--dr-aqua)]' : 'text-zinc-400 hover:text-zinc-200'}`}
        >
          {on && (
            <m.span
              layoutId="task-list-active"
              transition={{ type: 'spring', stiffness: 460, damping: 36 }}
              className="absolute inset-y-1 inset-x-0 rounded-full border border-[var(--dr-aqua)]/30 bg-[var(--dr-aqua)]/10"
            />
          )}
          <span className="relative z-10">{label}</span>
          {count > 0 && <span className="relative z-10 font-mono-tabular text-[10px] opacity-60">{count}</span>}
        </button>
        {on && custom && (
          <button
            type="button"
            aria-label="تعديل القائمة"
            onClick={() => openEdit(id)}
            className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full text-zinc-400 hover:text-[var(--dr-aqua)] cursor-pointer transition-colors"
          >
            <Pencil strokeWidth={1.75} className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </React.Fragment>
    );
  };

  if (editing) {
    const listCount = counts[editing.from] ?? 0;
    return (
      <div className="space-y-1" dir="rtl">
        <div className="flex items-center gap-1.5">
          <input
            autoFocus
            maxLength={24}
            value={editing.value}
            onChange={(e) => {
              if (editError) setEditError(null);
              if (confirmDelete) disarmDelete();
              setEditing({ ...editing, value: e.target.value });
            }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commitEdit(); } else if (e.key === 'Escape') closeEdit(); }}
            className="min-h-[44px] min-w-0 flex-1 rounded-full border border-[var(--dr-aqua)]/50 bg-black [html.theme-sun_&]:bg-white px-4 text-xs text-white [html.theme-sun_&]:text-zinc-900 focus:outline-none"
          />
          <button type="button" onClick={commitEdit} aria-label="حفظ" className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full border border-white/[0.07] text-[var(--dr-aqua)] cursor-pointer transition-colors">
            <Check strokeWidth={1.75} className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleDelete}
            aria-label={confirmDelete ? 'تأكيد حذف القائمة' : 'حذف القائمة'}
            className={
              confirmDelete
                ? 'flex min-h-[44px] shrink-0 items-center justify-center gap-1 rounded-full bg-rose-500 px-3 text-xs font-semibold text-white cursor-pointer transition-colors'
                : 'flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full border border-rose-400/30 text-rose-300 cursor-pointer transition-colors'
            }
          >
            <Trash2 strokeWidth={1.75} className="h-4 w-4" aria-hidden="true" />
            {confirmDelete && <span>تأكيد</span>}
          </button>
        </div>
        <div aria-live="polite" className="empty:hidden px-3 text-xs">
          {editError && <p className="text-rose-400">{editError}</p>}
          {confirmDelete && (
            <p className="text-rose-300 [html.theme-sun_&]:text-rose-700">
              <bdi>{listCount}</bdi> مهام هتتنقل لـ عام
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <MotionMaxScope>
      <div className="no-scrollbar flex items-center overflow-x-auto" dir="rtl">
        {pill('all', 'الكل', total)}
        {lists.map((l) => pill(l, l, counts[l] ?? 0))}
        {adding === null ? (
          <button
            type="button"
            onClick={() => { cancelledRef.current = false; setAdding(''); }}
            aria-label="قائمة جديدة"
            className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center text-zinc-500 hover:text-[var(--dr-aqua)] cursor-pointer"
          >
            <Plus strokeWidth={1.75} className="h-4 w-4" />
          </button>
        ) : (
          <m.input
            autoFocus
            maxLength={24}
            initial={{ width: 44, opacity: 0 }}
            animate={{ width: 130, opacity: 1 }}
            value={adding}
            onChange={(e) => setAdding(e.target.value)}
            onBlur={commitAdd}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commitAdd(); } else if (e.key === 'Escape') { e.preventDefault(); cancelledRef.current = true; setAdding(null); } }}
            placeholder="اسم القائمة"
            className="min-h-[44px] shrink-0 rounded-full border border-[var(--dr-aqua)]/50 bg-black [html.theme-sun_&]:bg-white px-3.5 text-xs text-white [html.theme-sun_&]:text-zinc-900 focus:outline-none"
          />
        )}
      </div>
    </MotionMaxScope>
  );
};
