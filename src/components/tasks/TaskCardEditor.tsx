import React, { useEffect, useRef, useState } from 'react';
import type { AnchorLike } from '../../engines/rhythm/dayTaskTimeline';
import { useBackPressHandler } from '../../utils/useBackPressHandler';
import type { DayTask } from '../../types/rhythm/dayTask';
import { TaskEditorHeader, type TextDraft } from './TaskEditorHeader';
import { TaskEditorMeta } from './TaskEditorMeta';
import { TaskEditorTimeGroup } from './TaskEditorTimeGroup';
import type { BusySpan } from './taskScrub';

/** Typed text stays local until blur or close, so a keystroke is never a synced write. */
function useDraft(saved: string, commit: (next: string) => void): TextDraft {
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

export interface TaskCardEditorProps {
  task: DayTask;
  lists: string[];
  dates: string[];
  todayIso: string;
  onPatch: (id: string, changes: Partial<DayTask>) => void;
  onClose: () => void;
  onDelete?: () => void;
  onAddList?: (name: string) => void;
  anchors?: AnchorLike[];
  busy?: BusySpan[];
}

/** Editor body only: inline under a card on phones, or inside TaskEditorOverlay. */
export const TaskCardEditor: React.FC<TaskCardEditorProps> = ({ task, lists, dates, todayIso, onPatch, onClose, onDelete, onAddList, anchors, busy }) => {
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

  return (
    <div className="space-y-3" data-task-editor="">
      <TaskEditorHeader title={title} onClose={onClose} onDelete={onDelete} />
      <TaskEditorTimeGroup task={task} dates={dates} todayIso={todayIso} patch={patch} anchors={anchors} busy={busy} />
      <TaskEditorMeta task={task} lists={lists} todayIso={todayIso} notes={notes} patch={patch} onDone={onClose} onAddList={onAddList} />
    </div>
  );
};
