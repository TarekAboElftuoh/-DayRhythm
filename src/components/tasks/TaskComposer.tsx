import React, { useState } from 'react';
import { ArrowUp } from 'lucide-react';
import { useAutoEmoji } from '../../hooks/useAutoEmoji';
import type { AnchorLike } from '../../engines/rhythm/dayTaskTimeline';
import { haptic } from '../../services/hapticBridge';
import { useBackPressHandler } from '../../utils/useBackPressHandler';
import type { DayTask, TaskPriority } from '../../types/rhythm/dayTask';
import { GlassButton } from '../ui/GlassButton';
import { ComposerPills, type ComposerFields } from './ComposerPills';
import { buildNewDayTask } from './newDayTask';
import type { BusySpan } from './taskScrub';

export const TaskComposer: React.FC<{
  todayIso: string;
  dates: string[];
  lists: string[];
  /** Date a new task gets on the current lens (`''` = none), so it shows up where it was typed. */
  defaultDate: string;
  /** List filter in force, if any. */
  defaultList: string | null;
  onSubmit: (task: DayTask) => void;
  anchors?: AnchorLike[];
  /** Today's taken time; shown while the picked date is today. */
  busy?: BusySpan[];
}> = ({ todayIso, dates, lists, defaultDate, defaultList, onSubmit, anchors, busy }) => {
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [engaged, setEngaged] = useState(false);
  /** Only what the user picked; absent keys follow the lens defaults. */
  const [picked, setPicked] = useState<Partial<ComposerFields>>({});

  // Shared auto emoji: instant local guess, then Gemini. Tap the emoji to dismiss.
  const { emoji, dismiss } = useAutoEmoji(title, { active: true });

  const fallbackList = defaultList ?? lists[0];
  const fields: ComposerFields = {
    ...picked,
    priority,
    listId: picked.listId && lists.includes(picked.listId) ? picked.listId : fallbackList,
    scheduledDate: picked.scheduledDate ?? defaultDate,
  };

  const expanded = engaged || title !== '';
  useBackPressHandler(engaged && title === '', () => { setEngaged(false); setPicked({}); }, 'tab');

  const change = ({ priority: next, ...rest }: Partial<ComposerFields>) => {
    if (next) setPriority(next);
    setPicked((p) => ({ ...p, ...rest }));
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = title.trim();
    if (!text) return;
    // A time or a repeat needs a day to sit on.
    const day = fields.scheduledDate || (fields.scheduledTime || fields.recurrence ? todayIso : undefined);
    onSubmit(buildNewDayTask({ ...fields, title: text, emoji, scheduledDate: day }));
    setTitle('');
    setEngaged(false);
    setPicked({});
    haptic('click');
  };

  return (
    <form
      onSubmit={submit}
      onKeyDown={(e) => { if (e.key === 'Escape') { setEngaged(false); setPicked({}); } }}
      className="space-y-2"
    >
      <div className="flex min-h-[48px] items-center gap-1 rounded-2xl border border-white/15 bg-black px-1.5 transition-colors focus-within:border-[var(--dr-aqua)]">
        {emoji && (
          <button type="button" onClick={dismiss} className="flex min-h-[44px] min-w-[44px] items-center justify-center text-lg cursor-pointer" aria-label="إزالة الإيموجي">
            {emoji}
          </button>
        )}
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onFocus={() => setEngaged(true)}
          placeholder="أضف مهمة..."
          aria-label="عنوان المهمة"
          enterKeyHint="send"
          className="min-h-[44px] min-w-0 flex-1 bg-transparent px-2 text-sm text-white placeholder:text-zinc-500 focus:outline-none"
        />
        {title.trim() && (
          <GlassButton variant="primary" size="icon" type="submit" className="h-11 w-11 shrink-0" aria-label="إضافة">
            <ArrowUp strokeWidth={2.25} className="h-4 w-4" />
          </GlassButton>
        )}
      </div>
      {expanded && (
        <ComposerPills value={fields} onChange={change} lists={lists} dates={dates} todayIso={todayIso} anchors={anchors} busy={busy} />
      )}
    </form>
  );
};
