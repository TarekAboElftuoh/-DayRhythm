import React, { useRef, useState } from 'react';
import { m } from 'framer-motion';
import { MotionMaxScope } from '../ui/MotionMaxScope';
import { Check, Pencil, Plus, Trash2 } from 'lucide-react';
import { haptic } from '../../services/hapticBridge';
import { DEFAULT_LISTS } from '../dashboard/useDayTasks';

const LONG_PRESS_MS = 480;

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
  const pressRef = useRef<{ timer: number; fired: boolean } | null>(null);

  const startPress = (name: string) => {
    if (DEFAULT_LISTS.includes(name)) return;
    const st = { timer: 0, fired: false };
    st.timer = window.setTimeout(() => {
      st.fired = true;
      haptic('click');
      setEditing({ from: name, value: name });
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
    if (editing && editing.value.trim()) {
      const to = editing.value.trim().slice(0, 24);
      onRename(editing.from, to);
      if (active === editing.from) onSelect(to);
    }
    setEditing(null);
  };

  const pill = (id: string, label: string, count: number) => {
    const on = active === id;
    const custom = !DEFAULT_LISTS.includes(id) && id !== 'all';
    return (
      <button
        key={id}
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
        {on && custom && (
          <span
            role="button"
            aria-label="تعديل القائمة"
            onClick={(e) => { e.stopPropagation(); setEditing({ from: id, value: id }); }}
            className="relative z-10 -me-1 flex h-6 w-6 items-center justify-center text-zinc-500 hover:text-white"
          >
            <Pencil strokeWidth={1.75} className="h-3 w-3" />
          </span>
        )}
      </button>
    );
  };

  if (editing) {
    return (
      <div className="flex items-center gap-1.5" dir="rtl">
        <input
          autoFocus
          maxLength={24}
          value={editing.value}
          onChange={(e) => setEditing({ ...editing, value: e.target.value })}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commitEdit(); } else if (e.key === 'Escape') setEditing(null); }}
          className="min-h-[44px] min-w-0 flex-1 rounded-full border border-[var(--dr-aqua)]/50 bg-black px-4 text-xs text-white focus:outline-none"
        />
        <button type="button" onClick={commitEdit} aria-label="حفظ" className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-white/[0.07] text-[var(--dr-aqua)] cursor-pointer">
          <Check strokeWidth={1.75} className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => { haptic('click'); onRemove(editing.from); if (active === editing.from) onSelect('all'); setEditing(null); }}
          aria-label="حذف القائمة"
          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-rose-400/30 text-rose-300 cursor-pointer"
        >
          <Trash2 strokeWidth={1.75} className="h-4 w-4" />
        </button>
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
          className="min-h-[44px] shrink-0 rounded-full border border-[var(--dr-aqua)]/50 bg-black px-3.5 text-xs text-white focus:outline-none"
        />
      )}
    </div>
    </MotionMaxScope>
  );
};
