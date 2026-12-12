import React, { useEffect, useState } from 'react';
import { ListTodo, Pin } from 'lucide-react';
import type { AnchorLike } from '../../../engines/rhythm/dayTaskTimeline';
import type { PrayerAnchorContext } from '../../../engines/rhythm/prayerAnchorResolver';
import { useAutoEmoji } from '../../../hooks/useAutoEmoji';
import { isAndroidNative } from '../../../services/androidPermissions';
import { refineSavedEmoji } from '../../../services/gemini/eventEmoji';
import { haptic } from '../../../services/hapticBridge';
import { requestPinAndroidWidget } from '../../../services/widgetDeepLinkBus';
import type { DayTask } from '../../../types/rhythm/dayTask';
import { PcModalFrame } from '../../ui/PcModalFrame';
import { ArmedDeleteButton } from '../ArmedDeleteButton';
import type { BusySpan } from '../taskScrub';
import type { TaskSheetSeed } from '../taskSheetDraft';
import { useTaskSheetDraft } from '../useTaskSheetDraft';
import { DurationTray } from './DurationTray';
import { ListTray } from './ListTray';
import { NotesTray } from './NotesTray';
import { RepeatTray } from './RepeatTray';
import { SubtasksTray } from './SubtasksTray';
import { TaskSheetPillBar, type TaskSheetTrayId } from './TaskSheetPillBar';
import { TaskSheetTitleRow } from './TaskSheetTitleRow';
import { WhenTray } from './WhenTray';
import { taskSheetTokens } from './taskSheetTokens';

export interface TaskSheetModalProps {
  isOpen: boolean;
  /** Absent/null = Add mode; DayTask = Edit mode. */
  task?: DayTask | null;
  seed?: TaskSheetSeed;
  lists: string[];
  dates: string[];
  todayIso: string;
  anchors?: AnchorLike[];
  prayerCtx?: PrayerAnchorContext;
  busy?: BusySpan[];
  onClose: () => void;
  onCreate: (task: DayTask) => void;
  onPatch: (id: string, changes: Partial<DayTask>) => void;
  onDelete?: (task: DayTask) => void;
  onAddList?: (name: string) => void;
}

// The important border utility takes precedence over the unlayered .aqua-sheet border.
const panelClassName = 'aqua-sheet flex w-full max-w-md max-h-full min-h-0 flex-col overflow-hidden rounded-[28px] border border-[var(--border-locked)]! text-[var(--text-primary)] sm:max-h-[88dvh] sm:rounded-2xl';
const bodyClassName = 'flex-1 min-h-0 overflow-y-auto overflow-x-clip px-5 sm:px-4 divide-y divide-[var(--border-locked)] [&_:is(input,textarea)]:bg-black [html.theme-sun_&_:is(input,textarea)]:bg-white';

/** Unified Add/Edit Task Sheet hosted inside a single PcModalFrame. */
export const TaskSheetModal: React.FC<TaskSheetModalProps> = ({
  isOpen, task, seed, lists, dates, todayIso, anchors, prayerCtx, busy,
  onClose, onCreate, onPatch, onDelete, onAddList,
}) => {
  const { draft, isEdit, update, setDate, setTime, setPrayerAnchor, setRecurrence, dismissEmoji, planSave } =
    useTaskSheetDraft({ isOpen, task, lists, todayIso, seed });
  const [tray, setTray] = useState<TaskSheetTrayId | null>(null);

  const autoActive = isOpen && !isEdit && !draft.emoji && !draft.emojiDismissed;
  const { emoji: autoEmoji, dismiss: dismissAuto } = useAutoEmoji(draft.title, { active: autoActive });
  const shownEmoji = draft.emojiDismissed ? '' : (draft.emoji || (!isEdit ? autoEmoji : ''));

  useEffect(() => { setTray(null); }, [isOpen, task?.id, seed?.scheduledDate, seed?.scheduledTime]);

  const toggleTray = (id: TaskSheetTrayId) => {
    haptic('tick');
    setTray((cur) => (cur === id ? null : id));
  };

  const handleSave = () => {
    const plan = planSave(isEdit ? undefined : (autoEmoji || undefined));
    if (plan.kind === 'invalid') return;
    if (plan.kind === 'create') {
      onCreate(plan.task);
      void refineSavedEmoji(plan.task.title, plan.task.emoji ?? '', (emoji) => onPatch(plan.task.id, { emoji }));
      haptic('click');
      onClose();
      return;
    }
    if (plan.kind === 'patch' && task) {
      onPatch(task.id, plan.changes);
      haptic('click');
    }
    onClose();
  };

  const heading = isEdit ? 'تعديل المهمة' : 'إضافة مهمة';

  return (
    <PcModalFrame
      isOpen={isOpen} dir="rtl" ariaLabel={heading}
      onClose={onClose} onEscape={onClose} onBack={onClose}
      backdropClassName={taskSheetTokens.backdrop} panelClassName={panelClassName}
    >
      <div className={taskSheetTokens.handle} aria-hidden="true" />

      <div className={bodyClassName}>
        <section className="space-y-3 py-3">
          <h2 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
            <ListTodo strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" aria-hidden="true" />
            <span>{heading}</span>
          </h2>
          <TaskSheetTitleRow
            title={draft.title}
            onTitleChange={(title) => update({ title })}
            onSubmit={handleSave}
            isEdit={isEdit}
            shownEmoji={shownEmoji}
            onEmojiChange={(emoji) => update({ emoji, emojiDismissed: false })}
            onDismissEmoji={() => { dismissAuto(); dismissEmoji(); }}
            priority={draft.priority}
            onPriorityChange={(priority) => update({ priority })}
          />
        </section>

        <WhenTray
          id={task ? `sheet-edit-${task.id}` : 'sheet-add'}
          dates={dates}
          scheduledDate={draft.scheduledDate}
          scheduledTime={draft.scheduledTime}
          prayerAnchor={draft.prayerAnchor}
          prayerCtx={prayerCtx}
          allowOverlap={draft.allowOverlap}
          gridVisibility={draft.gridVisibility}
          todayIso={todayIso}
          editingTaskId={task?.id}
          anchors={anchors}
          busy={busy}
          onDateChange={setDate}
          onTimeChange={setTime}
          onPrayerAnchorChange={setPrayerAnchor}
          onAllowOverlapChange={(allowOverlap) => update({ allowOverlap })}
          onGridVisibilityChange={(gridVisibility) => update({ gridVisibility })}
        />

        <TaskSheetPillBar
          tray={tray} onToggleTray={toggleTray} durationMin={draft.durationMin}
          listId={draft.listId} hasRecurrence={Boolean(draft.recurrence)}
          dueDate={draft.dueDate} todayIso={todayIso} onDueDateChange={(dueDate) => update({ dueDate })}
          hasNotes={draft.notes.trim().length > 0} subtasksCount={draft.subtasks.length}
        />

        {tray === 'duration' && <DurationTray value={draft.durationMin} onChange={(durationMin) => update({ durationMin })} />}
        {tray === 'list' && <ListTray lists={lists} value={draft.listId} onChange={(listId) => update({ listId })} onAddList={onAddList} />}
        {tray === 'repeat' && (
          <RepeatTray
            value={draft.recurrence}
            onChange={setRecurrence}
            anchorIso={draft.dueDate ?? (draft.scheduledDate || todayIso)}
            todayIso={todayIso}
          />
        )}

        <NotesTray value={draft.notes} open={tray === 'notes'} onChange={(notes) => update({ notes })} />
        <SubtasksTray subtasks={draft.subtasks} open={tray === 'subtasks'} onChange={(subtasks) => update({ subtasks })} />
      </div>

      <div className={taskSheetTokens.footer}>
        <button
          type="button" onClick={handleSave} disabled={!draft.title.trim()}
          className={`${taskSheetTokens.chipOn} flex-1 disabled:cursor-not-allowed disabled:opacity-45`}
        >
          {isEdit ? 'حفظ' : 'إضافة'}
        </button>
        <button type="button" onClick={onClose} className={taskSheetTokens.chip}>
          إلغاء
        </button>
        {isEdit && task && isAndroidNative() && (
          <button
            type="button"
            onClick={() => {
              haptic('tick');
              requestPinAndroidWidget('tasks', task.id);
            }}
            className={taskSheetTokens.chip}
            aria-label="تثبيت المهمة كودجت"
            title="تثبيت المهمة كودجت"
          >
            <Pin strokeWidth={1.75} className="w-4 h-4" />
          </button>
        )}
        {isEdit && task && onDelete && <ArmedDeleteButton label="حذف المهمة" onConfirm={() => onDelete(task)} />}
      </div>
    </PcModalFrame>
  );
};
