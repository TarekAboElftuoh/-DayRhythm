import React, { useEffect, useState } from 'react';
import { List, Repeat, Timer } from 'lucide-react';
import type { AnchorLike } from '../../../engines/rhythm/dayTaskTimeline';
import { useAutoEmoji } from '../../../hooks/useAutoEmoji';
import { refineSavedEmoji } from '../../../services/gemini/eventEmoji';
import { haptic } from '../../../services/hapticBridge';
import type { DayTask } from '../../../types/rhythm/dayTask';
import { GlassButton } from '../../ui/GlassButton';
import { PcModalFrame } from '../../ui/PcModalFrame';
import { ArmedDeleteButton } from '../ArmedDeleteButton';
import type { BusySpan } from '../taskScrub';
import { useTaskSheetDraft } from '../useTaskSheetDraft';
import { DeadlinePill } from './DeadlinePill';
import { DurationTray } from './DurationTray';
import { ListTray } from './ListTray';
import { NotesPill, NotesTray } from './NotesTray';
import { RepeatTray } from './RepeatTray';
import { SubtasksPill, SubtasksTray } from './SubtasksTray';
import { TaskSheetTitleRow } from './TaskSheetTitleRow';
import { WhenTray } from './WhenTray';
import { sheetChip, taskSheetTokens } from './taskSheetTokens';

type TrayId = 'duration' | 'list' | 'repeat' | 'notes' | 'subtasks';

export interface TaskSheetModalProps {
  isOpen: boolean;
  /** Absent/null = Add mode; DayTask = Edit mode. */
  task?: DayTask | null;
  lists: string[];
  dates: string[];
  todayIso: string;
  anchors?: AnchorLike[];
  busy?: BusySpan[];
  onClose: () => void;
  onCreate: (task: DayTask) => void;
  onPatch: (id: string, changes: Partial<DayTask>) => void;
  onDelete?: (task: DayTask) => void;
  onAddList?: (name: string) => void;
}

/** Unified pure-OLED Add/Edit Task Sheet hosted inside a single PcModalFrame. */
export const TaskSheetModal: React.FC<TaskSheetModalProps> = ({
  isOpen, task, lists, dates, todayIso, anchors, busy,
  onClose, onCreate, onPatch, onDelete, onAddList,
}) => {
  const { draft, isEdit, update, setDate, setTime, setRecurrence, dismissEmoji, planSave } =
    useTaskSheetDraft({ isOpen, task, lists, todayIso });
  const [tray, setTray] = useState<TrayId | null>(null);

  const autoActive = isOpen && !isEdit && !draft.emoji && !draft.emojiDismissed;
  const { emoji: autoEmoji, dismiss: dismissAuto } = useAutoEmoji(draft.title, { active: autoActive });
  const shownEmoji = draft.emojiDismissed ? '' : (draft.emoji || (!isEdit ? autoEmoji : ''));

  useEffect(() => { setTray(null); }, [isOpen, task?.id]);

  const toggleTray = (id: TrayId) => {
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
      isOpen={isOpen}
      dir="rtl"
      ariaLabel={isEdit ? 'تعديل المهمة' : 'إضافة مهمة'}
      onClose={onClose}
      onEscape={onClose}
      onBack={onClose}
      backdropClassName={taskSheetTokens.backdrop}
      panelClassName={taskSheetTokens.panel}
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
          allowOverlap={draft.allowOverlap}
          todayIso={todayIso}
          editingTaskId={task?.id}
          anchors={anchors}
          busy={busy}
          onDateChange={setDate}
          onTimeChange={setTime}
          onAllowOverlapChange={(allowOverlap) => update({ allowOverlap })}
        />

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none]">
          <button type="button" aria-expanded={tray === 'duration'} onClick={() => toggleTray('duration')} className={sheetChip(tray === 'duration' || Boolean(draft.durationMin))}>
            <Timer strokeWidth={1.75} className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{draft.durationMin ? <><bdi dir="ltr" className="font-mono-tabular">{draft.durationMin}</bdi> د</> : 'مدة'}</span>
          </button>

          <button type="button" aria-expanded={tray === 'list'} onClick={() => toggleTray('list')} className={sheetChip(tray === 'list')}>
            <List strokeWidth={1.75} className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="max-w-[84px] truncate">{draft.listId || 'قائمة'}</span>
          </button>

          <button type="button" aria-expanded={tray === 'repeat'} onClick={() => toggleTray('repeat')} className={sheetChip(tray === 'repeat' || Boolean(draft.recurrence))}>
            <Repeat strokeWidth={1.75} className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{draft.recurrence ? 'متكررة' : 'تكرار'}</span>
          </button>

          <DeadlinePill value={draft.dueDate} todayIso={todayIso} onChange={(dueDate) => update({ dueDate })} />
          <NotesPill hasNotes={draft.notes.trim().length > 0} open={tray === 'notes'} onToggle={() => toggleTray('notes')} />
          <SubtasksPill count={draft.subtasks.length} open={tray === 'subtasks'} onToggle={() => toggleTray('subtasks')} />
        </div>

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
        <button type="button" onClick={onClose} className="glass-btn min-h-11 shrink-0 cursor-pointer rounded-xl px-4 text-sm font-medium text-zinc-200">
          إلغاء
        </button>
        {isEdit && task && onDelete && <ArmedDeleteButton label="حذف المهمة" onConfirm={() => onDelete(task)} />}
      </div>
    </PcModalFrame>
  );
};
