import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import type { AnchorLike } from '../../engines/rhythm/dayTaskTimeline';
import { useMinWidth } from '../../hooks/useMinWidth';
import { useBackPressHandler } from '../../utils/useBackPressHandler';
import type { DayTask } from '../../types/rhythm/dayTask';
import { CreateEventDatePicker } from '../dashboard/CreateEventDatePicker';
import { schedulePatch } from '../dashboard/dayTaskModel';
import { AllowOverlapRow } from './AllowOverlapRow';
import { AnyDateRow } from './ComposerPills';
import { DurationPicker, chipClass } from './DurationPicker';
import { LinkifiedText, splitLinks } from './LinkifiedText';
import { RecurrencePicker } from './RecurrencePicker';
import { TimeScrubTrack } from './ScrubTracks';
import { SubtaskList } from './SubtaskList';
import type { BusySpan } from './taskScrub';

const field = 'w-full rounded-xl border border-white/15 bg-black px-3 text-sm text-white placeholder:text-zinc-500 focus:border-[var(--dr-aqua)] focus:outline-none';

const Section: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="space-y-1">
    <p className="text-xs font-medium text-zinc-500">{label}</p>
    {children}
  </div>
);

/** Typed text stays local until blur or close, so a keystroke is never a synced write. */
function useDraft(saved: string, commit: (next: string) => void) {
  const [draft, setDraft] = useState<string | null>(null);
  const latest = useRef({ draft, saved, commit });
  latest.current = { draft, saved, commit };
  const flush = useRef(() => {
    const { draft: next, saved: prev, commit: write } = latest.current;
    if (next !== null && next !== prev) write(next);
  }).current;
  useEffect(() => flush, [flush]);
  return { value: draft ?? saved, onChange: (next: string) => setDraft(next), onBlur: () => { flush(); setDraft(null); } };
}

export const TaskCardEditor: React.FC<{
  task: DayTask;
  lists: string[];
  dates: string[];
  todayIso: string;
  onPatch: (id: string, changes: Partial<DayTask>) => void;
  onClose: () => void;
  anchors?: AnchorLike[];
  busy?: BusySpan[];
}> = ({ task, lists, dates, todayIso, onPatch, onClose, anchors, busy }) => {
  const sheet = useMinWidth(1024);
  const patch = (changes: Partial<DayTask>) => onPatch(task.id, changes);
  const title = useDraft(task.title, (next) => { if (next.trim()) patch({ title: next.trim() }); });
  const notes = useDraft(task.notes ?? '', (next) => patch({ notes: next.trim() || undefined }));

  useBackPressHandler(true, onClose, 'sheet');
  useEffect(() => {
    // Capture + the back stack: Escape closes only the topmost layer (a calendar before the editor).
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || (e.target instanceof HTMLElement && e.target.dataset.escLocal !== undefined)) return;
      window.dispatchEvent(new CustomEvent('dayrhythm:back-press', { cancelable: true }));
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const date = task.scheduledDate ?? '';
  const body = (
    <div className="space-y-3">
      <input type="text" aria-label="عنوان المهمة" value={title.value} onChange={(e) => title.onChange(e.target.value)} onBlur={title.onBlur}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} className={`${field} min-h-[44px]`} />
      <Section label="ملاحظات">
        <textarea aria-label="ملاحظات" rows={3} value={notes.value} onChange={(e) => notes.onChange(e.target.value)} onBlur={notes.onBlur} placeholder="تفاصيل أو روابط..." className={`${field} py-2`} />
        {splitLinks(notes.value).some((s) => s.href) && (
          <p className="whitespace-pre-wrap text-xs text-zinc-400 [overflow-wrap:anywhere]"><LinkifiedText text={notes.value} /></p>
        )}
      </Section>
      <Section label="موعد التنفيذ">
        <AnyDateRow id={`edit-${task.id}`} dates={dates} value={date} todayIso={todayIso} onChange={(iso) => patch(schedulePatch(iso, iso ? task.scheduledTime : undefined))} />
        <TimeScrubTrack
          anchors={anchors}
          busy={!date || date === todayIso ? busy?.filter((b) => b.id !== task.id) : undefined}
          value={task.scheduledTime ?? ''}
          onChange={(t) => patch(schedulePatch(date || (t ? todayIso : undefined), t))}
        />
      </Section>
      <Section label="المدة"><DurationPicker value={task.durationMin} onChange={(durationMin) => patch({ durationMin })} /></Section>
      <AllowOverlapRow checked={Boolean(task.allowOverlap)} onChange={(next) => patch({ allowOverlap: next || undefined })} />
      <Section label="آخر ميعاد">
        <div className="flex items-center gap-2">
          <div className="h-11 w-32 [&>div]:h-full">
            <CreateEventDatePicker value={task.dueDate ?? todayIso} todayIso={todayIso} onPick={(dueDate) => patch({ dueDate })} />
          </div>
          {task.dueDate ? (
            <button type="button" onClick={() => patch({ dueDate: undefined })} className={chipClass(false)}>مسح</button>
          ) : <span className="text-xs text-zinc-500">بدون</span>}
        </div>
      </Section>
      <Section label="التكرار">
        <RecurrencePicker value={task.recurrence} onChange={(recurrence) => patch({ recurrence })} anchorIso={task.dueDate ?? (date || todayIso)} todayIso={todayIso} />
      </Section>
      <Section label="القائمة">
        <div className="flex flex-wrap gap-1">
          {lists.map((l) => (
            <button key={l} type="button" aria-pressed={l === task.listId} onClick={() => patch({ listId: l })} className={chipClass(l === task.listId)}>{l}</button>
          ))}
        </div>
      </Section>
      <Section label="المهام الفرعية"><SubtaskList subtasks={task.subtasks} onChange={(subtasks) => patch({ subtasks })} /></Section>
    </div>
  );

  if (!sheet) return <div className="px-3 pb-3" data-task-editor="">{body}</div>;

  return createPortal(
    <div className="fixed inset-0 z-[200] bg-black/60" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label="تعديل المهمة" dir="rtl" className="absolute inset-y-0 end-0 flex w-[420px] max-w-full flex-col border-s border-white/15 bg-black">
        <div className="flex items-center justify-between gap-2 border-b border-white/15 px-4 py-2">
          <p className="truncate text-sm font-bold text-white">تعديل المهمة</p>
          <button type="button" aria-label="إغلاق" onClick={onClose} className="flex min-h-[44px] min-w-[44px] items-center justify-center text-zinc-400 cursor-pointer">
            <X strokeWidth={1.75} className="h-4 w-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">{body}</div>
      </div>
    </div>,
    document.body
  );
};
