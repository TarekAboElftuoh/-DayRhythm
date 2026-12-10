import React, { useState } from 'react';
import { Check, Plus } from 'lucide-react';
import type { DayTask } from '../../types/rhythm/dayTask';
import { CreateEventDatePicker } from '../dashboard/CreateEventDatePicker';
import { AllowOverlapRow } from './AllowOverlapRow';
import { chipClass } from './DurationPicker';
import { LinkifiedText, splitLinks } from './LinkifiedText';
import { SubtaskList } from './SubtaskList';
import { EditorSection, editorField, type TextDraft } from './TaskEditorHeader';
import { PRIORITY_HEX, PRIORITY_LABEL } from './taskScrub';

/** What: priority, deadline, list, notes, subtasks, the overlap switch and the done button. */
export const TaskEditorMeta: React.FC<{
  task: DayTask;
  lists: string[];
  todayIso: string;
  notes: TextDraft;
  patch: (changes: Partial<DayTask>) => void;
  onDone: () => void;
  onAddList?: (name: string) => void;
}> = ({ task, lists, todayIso, notes, patch, onDone, onAddList }) => {
  const [addingList, setAddingList] = useState<string | null>(null);
  const submitList = () => {
    const clean = (addingList ?? '').trim().slice(0, 24);
    if (clean && onAddList) {
      onAddList(clean);
      patch({ listId: clean });
    }
    setAddingList(null);
  };

  return (
    <>
      <div className="space-y-3 rounded-2xl border border-white/10 bg-[#18181B] p-3">
        <EditorSection label="الأولوية">
          <div className="flex gap-1">
            {(['high', 'medium', 'low'] as const).map((p) => (
              <button key={p} type="button" aria-pressed={p === task.priority} onClick={() => patch({ priority: p })} className={`${chipClass(p === task.priority)} flex-1 gap-1.5`}>
                <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ background: PRIORITY_HEX[p] }} />
                {PRIORITY_LABEL[p]}
              </button>
            ))}
          </div>
        </EditorSection>
        <EditorSection label="آخر ميعاد">
          <div className="flex items-center gap-2">
            <div className="h-11 w-32 [&>div]:h-full">
              <CreateEventDatePicker value={task.dueDate ?? todayIso} todayIso={todayIso} onPick={(dueDate) => patch({ dueDate })} />
            </div>
            {task.dueDate ? (
              <button type="button" onClick={() => patch({ dueDate: undefined })} className={chipClass(false)}>مسح</button>
            ) : <span className="text-xs text-zinc-400">بدون</span>}
          </div>
        </EditorSection>
        <EditorSection label="القائمة">
          <div className="flex flex-wrap items-center gap-1">
            {lists.map((l) => (
              <button key={l} type="button" aria-pressed={l === task.listId} onClick={() => patch({ listId: l })} className={chipClass(l === task.listId)}>{l}</button>
            ))}
            {onAddList && (
              addingList === null ? (
                <button type="button" aria-label="قائمة جديدة" onClick={() => setAddingList('')} className={chipClass(false)}>
                  <Plus strokeWidth={1.75} className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : (
                <div className="flex items-center gap-1">
                  <input
                    autoFocus
                    type="text"
                    maxLength={24}
                    data-esc-local=""
                    aria-label="اسم القائمة الجديدة"
                    placeholder="اسم القائمة"
                    value={addingList}
                    onChange={(e) => setAddingList(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') { e.preventDefault(); submitList(); }
                      else if (e.key === 'Escape') { e.preventDefault(); setAddingList(null); }
                    }}
                    className="min-h-[44px] w-32 rounded-xl border border-[var(--dr-aqua)]/50 bg-black [html.theme-sun_&]:bg-white px-3 text-xs text-white [html.theme-sun_&]:text-zinc-900 placeholder:text-zinc-500 focus:outline-none"
                  />
                  <button type="button" aria-label="حفظ القائمة" onClick={submitList} className={chipClass(true)}>
                    <Check strokeWidth={1.75} className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              )
            )}
          </div>
        </EditorSection>
        <EditorSection label="ملاحظات">
          <textarea aria-label="ملاحظات" rows={3} value={notes.value} onChange={(e) => notes.onChange(e.target.value)} onBlur={notes.onBlur} placeholder="تفاصيل أو روابط..." className={`${editorField} py-2`} />
          {splitLinks(notes.value).some((s) => s.href) && (
            <p className="whitespace-pre-wrap text-xs text-zinc-400 [overflow-wrap:anywhere]"><LinkifiedText text={notes.value} /></p>
          )}
        </EditorSection>
        <EditorSection label="المهام الفرعية"><SubtaskList subtasks={task.subtasks} onChange={(subtasks) => patch({ subtasks })} /></EditorSection>
        <AllowOverlapRow checked={Boolean(task.allowOverlap)} onChange={(next) => patch({ allowOverlap: next || undefined })} />
      </div>
      <button type="button" onClick={onDone} className="min-h-[44px] w-full cursor-pointer rounded-xl bg-[#7FFFD4] text-sm font-bold text-black">تم</button>
    </>
  );
};
