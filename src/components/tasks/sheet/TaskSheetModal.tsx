import React, { useEffect, useState } from 'react';
import { Pin } from 'lucide-react';
import type { AnchorLike } from '../../../engines/rhythm/dayTaskTimeline';
import type { PrayerAnchorContext } from '../../../engines/rhythm/prayerAnchorResolver';
import { useAutoEmoji } from '../../../hooks/useAutoEmoji';
import { isAndroidNative } from '../../../services/androidPermissions';
import { refineSavedEmoji } from '../../../services/gemini/eventEmoji';
import { haptic } from '../../../services/hapticBridge';
import { requestPinAndroidWidget } from '../../../services/widgetDeepLinkBus';
import type { DayTask } from '../../../types/rhythm/dayTask';
import { GlassButton } from '../../ui/GlassButton';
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

/** Unified pure-OLED Add/Edit Task Sheet hosted inside a single PcModalFrame. */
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

  return (
    <PcModalFrame
      isOpen={isOpen} dir="rtl" ariaLabel={isEdit ? 'تعديل المهمة' : 'إضافة مهمة'}
      onClose={onClose} onEscape={onClose} onBack={onClose}
      backdropClassName={taskSheetTokens.backdrop} panelClassName={taskSheetTokens.panel}
    >
      <div className={taskSheetTokens.handle} aria-hidden="true" />

      <div className={taskSheetTokens.body}>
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
        <GlassButton variant="primary" onClick={handleSave} disabled={!draft.title.trim()} className="flex-1">
          {isEdit ? 'حفظ' : 'إضافة'}
        </GlassButton>
        <button type="button" onClick={onClose} className="glass-btn min-h-11 shrink-0 cursor-pointer rounded-xl px-4 text-sm font-medium text-[var(--text-primary)]">
          إلغاء
        </button>
        {isEdit && task && isAndroidNative() && (
          <button
            type="button"
            onClick={() => {
              haptic('tick');
              requestPinAndroidWidget('tasks', task.id);
            }}
            className="glass-btn min-h-11 min-w-11 shrink-0 flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--dr-aqua)] transition-colors cursor-pointer"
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
