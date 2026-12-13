import React, { useEffect, useRef, useState } from 'react';
import { m } from 'framer-motion';
import { MotionMaxScope } from '../ui/MotionMaxScope';
import { Pencil, Plus } from 'lucide-react';
import { haptic } from '../../services/hapticBridge';
import { DEFAULT_LISTS } from '../dashboard/useDayTasks';

import { ListStripEditor, listPill } from './ListStripEditor';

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
  const [editing, setEditing] = useState<string | null>(null);
  const pressRef = useRef<{ timer: number; fired: boolean } | null>(null);

  useEffect(() => () => {
    if (pressRef.current) window.clearTimeout(pressRef.current.timer);
  }, []);

  const startPress = (name: string) => {
    if (name === 'all' || DEFAULT_LISTS.includes(name)) return;
    const st = { timer: 0, fired: false };
    st.timer = window.setTimeout(() => {
      st.fired = true;
      haptic('click');
      setEditing(name);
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
          aria-pressed={on}
          className={`${listPill(on)} select-none`}
        >
          <span>{label}</span>
          {count > 0 && <bdi dir="ltr" className="font-mono-tabular text-[11px] opacity-60">{count}</bdi>}
        </button>
        {on && custom && (
          <button
            type="button"
            aria-label="تعديل القائمة"
            onClick={() => setEditing(id)}
            className={listPill(false)}
          >
            <Pencil strokeWidth={1.75} className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </React.Fragment>
    );
  };

  if (editing !== null) {
    return (
      <ListStripEditor
        name={editing} count={counts[editing] ?? 0} lists={lists}
        onClose={() => setEditing(null)}
        onRename={(to) => {
          onRename(editing, to);
          if (active === editing) onSelect(to);
        }}
        onRemove={() => {
          onRemove(editing);
          if (active === editing) onSelect('all');
        }}
      />
    );
  }

  return (
    <MotionMaxScope>
      <div className="no-scrollbar flex items-center gap-1 overflow-x-auto" dir="rtl">
        {pill('all', 'الكل', total)}
        {lists.map((l) => pill(l, l, counts[l] ?? 0))}
        {adding === null ? (
          <button
            type="button"
            onClick={() => { cancelledRef.current = false; setAdding(''); }}
            aria-label="قائمة جديدة"
            className={listPill(false)}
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
            className="min-h-[44px] shrink-0 rounded-xl border border-[var(--border-locked)] bg-[var(--bg-surface)] focus:border-[var(--dr-aqua)] px-3 text-xs text-[var(--text-primary)] focus:outline-none"
          />
        )}
      </div>
    </MotionMaxScope>
  );
};
