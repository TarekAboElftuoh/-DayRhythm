import React, { useState } from 'react';
import { CircleCheck, ChevronDown, ChevronUp, Circle } from 'lucide-react';
import type { Subtask } from '../../types/rhythm/dayTask';
import { newId } from '../dashboard/dayTaskModel';
import { toggleSubtask } from '../dashboard/subtaskOps';
import { ArmedDeleteButton } from './ArmedDeleteButton';
import { taskSheetTokens } from './sheet/taskSheetTokens';

const btn = 'dr-press flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl text-[var(--text-muted)] cursor-pointer disabled:opacity-25 disabled:cursor-default';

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
    <div className="space-y-1.5">
      {subtasks.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-[var(--border-locked)] bg-[var(--bg-card-elevated)]">
          {subtasks.map((s, i) => (
            <div key={s.id} className={`${taskSheetTokens.subtaskRow} last:border-b-0`}>
              <button type="button" className={btn} aria-label={s.done ? `إعادة فتح ${s.title}` : `إتمام ${s.title}`} onClick={() => onChange(toggleSubtask(subtasks, s.id))}>
                {s.done ? <CircleCheck strokeWidth={1.75} className="h-4 w-4 text-[var(--dr-success)]" /> : <Circle strokeWidth={1.75} className="h-4 w-4" />}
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
                    if (e.key === 'Enter') { e.preventDefault(); rename(); }
                    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setEditing(null); }
                  }}
                  className={`${taskSheetTokens.field} flex-1 text-xs`}
                />
              ) : (
                <button type="button" onClick={() => setEditing({ id: s.id, title: s.title })} className={`dr-press min-h-11 min-w-0 flex-1 line-clamp-2 break-words px-1 text-start dr-phone-body text-xs cursor-text ${s.done ? 'text-[var(--text-muted)] line-through' : 'text-ink'}`}>
                  {s.title}
                </button>
              )}
              <button type="button" className={btn} aria-label={`تقديم ${s.title}`} disabled={i === 0} onClick={() => move(i, -1)}>
                <ChevronUp strokeWidth={1.75} className="h-4 w-4" />
              </button>
              <button type="button" className={btn} aria-label={`تأخير ${s.title}`} disabled={i === subtasks.length - 1} onClick={() => move(i, 1)}>
                <ChevronDown strokeWidth={1.75} className="h-4 w-4" />
              </button>
              <ArmedDeleteButton label={`حذف ${s.title}`} onConfirm={() => onChange(subtasks.filter((x) => x.id !== s.id))} />
            </div>
          ))}
        </div>
      )}
      <input
        type="text"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
        enterKeyHint="done"
        aria-label="مهمة فرعية جديدة"
        placeholder="مهمة فرعية... (Enter)"
        className={`${taskSheetTokens.field} text-xs`}
      />
    </div>
  );
};
