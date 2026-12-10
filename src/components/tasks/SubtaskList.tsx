import React, { useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp, Circle, Trash2 } from 'lucide-react';
import type { Subtask } from '../../types/rhythm/dayTask';
import { newId } from '../dashboard/dayTaskModel';

const btn = 'flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-zinc-400 cursor-pointer disabled:opacity-25 disabled:cursor-default';
const field = 'min-h-[44px] min-w-0 rounded-xl border border-white/15 bg-black px-3 text-xs text-white placeholder:text-zinc-500 focus:border-[var(--dr-aqua)] focus:outline-none';

export const SubtaskList: React.FC<{ subtasks: Subtask[]; onChange: (next: Subtask[]) => void }> = ({ subtasks, onChange }) => {
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<{ id: string; title: string } | null>(null);

  const add = () => {
    const title = draft.trim();
    if (!title) return;
    onChange([...subtasks, { id: newId(), title, done: false }]);
    setDraft('');
  };
  const rename = () => {
    const title = editing?.title.trim();
    if (editing && title) onChange(subtasks.map((s) => (s.id === editing.id ? { ...s, title } : s)));
    setEditing(null);
  };
  const move = (from: number, step: -1 | 1) => {
    const next = [...subtasks];
    [next[from], next[from + step]] = [next[from + step], next[from]];
    onChange(next);
  };

  return (
    <div className="space-y-1">
      {subtasks.map((s, i) => (
        <div key={s.id} className="flex items-center">
          <button type="button" className={btn} aria-label={s.done ? `إعادة فتح ${s.title}` : `إتمام ${s.title}`} onClick={() => onChange(subtasks.map((x) => (x.id === s.id ? { ...x, done: !x.done } : x)))}>
            {s.done ? <CheckCircle2 strokeWidth={1.75} className="h-4 w-4 text-[var(--dr-success)]" /> : <Circle strokeWidth={1.75} className="h-4 w-4" />}
          </button>
          {editing?.id === s.id ? (
            <input
              autoFocus
              data-esc-local=""
              aria-label="اسم المهمة الفرعية"
              value={editing.title}
              onChange={(e) => setEditing({ id: s.id, title: e.target.value })}
              onBlur={rename}
              onKeyDown={(e) => {
                if (e.key === 'Enter') { e.preventDefault(); rename(); } else if (e.key === 'Escape') { e.preventDefault(); setEditing(null); }
              }}
              className={`${field} flex-1`}
            />
          ) : (
            <button type="button" onClick={() => setEditing({ id: s.id, title: s.title })} className={`min-h-[44px] min-w-0 flex-1 truncate px-1 text-start text-xs cursor-text ${s.done ? 'text-zinc-500 line-through' : 'text-zinc-200'}`}>
              {s.title}
            </button>
          )}
          <button type="button" className={btn} aria-label={`تقديم ${s.title}`} disabled={i === 0} onClick={() => move(i, -1)}>
            <ChevronUp strokeWidth={1.75} className="h-4 w-4" />
          </button>
          <button type="button" className={btn} aria-label={`تأخير ${s.title}`} disabled={i === subtasks.length - 1} onClick={() => move(i, 1)}>
            <ChevronDown strokeWidth={1.75} className="h-4 w-4" />
          </button>
          <button type="button" className={btn} aria-label={`حذف ${s.title}`} onClick={() => onChange(subtasks.filter((x) => x.id !== s.id))}>
            <Trash2 strokeWidth={1.75} className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
      <input
        type="text"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
        enterKeyHint="done"
        aria-label="مهمة فرعية جديدة"
        placeholder="مهمة فرعية... (Enter)"
        className={`${field} w-full`}
      />
    </div>
  );
};
