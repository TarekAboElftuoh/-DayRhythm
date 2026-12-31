import React from 'react';
import { m } from 'framer-motion';
import { Pencil } from 'lucide-react';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { DYNAMIC_HABIT_ANCHOR_LABELS } from '../../engines/lifeRhythmEngine';
import { HabitAnchorLabel } from '../habits/HabitAnchorLabel';
import { reminderLabelAr } from '../../engines/rhythm/habitReminder';
import { haptic } from '../../services/hapticBridge';
import type { AppLanguage, DynamicHabit, ResolvedHabitPlacement } from '../../types/dayrhythm';
import { useSweep } from '../../hooks/useSweep';
import { EmojiText } from '../EmojiText';
import { FluentEmoji } from '../FluentEmoji';
import { CompletionCheckIcon, InkStrikeTitle } from '../ui/CompletionInk';
import { GlassButton } from '../ui/GlassButton';
import { TimeRange } from '../ui/TimeText';

const HABIT_LAYOUT_SPRING = { type: 'spring' as const, stiffness: 420, damping: 38, mass: 0.9 };

export interface HabitRowProps {
  item: ResolvedHabitPlacement;
  language: AppLanguage;
  canUpdateHabit: boolean;
  onToggleToday?: (habitId: string) => void;
  onEdit: (habit: DynamicHabit) => void;
}

export const HabitRow: React.FC<HabitRowProps> = ({
  item, language, canUpdateHabit, onToggleToday, onEdit,
}) => {
  const { habit, dueToday, completedToday, skippedReasonAr, slot, isFallbackSlot, isFlexibleUnplaced } = item;
  const anchorMeta = DYNAMIC_HABIT_ANCHOR_LABELS[item.activeAnchor ?? habit.anchor];
  const { ref: sweepRef, fireSweep } = useSweep<HTMLDivElement>();

  const handleToggle = () => {
    haptic('click');
    if (!completedToday) fireSweep();
    onToggleToday?.(habit.id);
  };

  return (
    <m.div
      ref={sweepRef}
      layout="position"
      transition={HABIT_LAYOUT_SPRING}
      className="relative flex min-h-16 shrink-0 items-center py-1 justify-between gap-3 overflow-hidden px-1 text-xs"
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <GlassButton
          variant="ghost"
          size="icon"
          onClick={handleToggle}
          aria-label={completedToday ? `إلغاء إنجاز ${habit.title}` : `إنجاز ${habit.title}`}
          className="shrink-0"
        >
          <CompletionCheckIcon
            completed={completedToday}
            sizeClassName="h-4 w-4"
            uncheckedClassName="text-[var(--text-muted)] hover:text-[var(--dr-aqua)]"
          />
        </GlassButton>
        <div className="min-w-0 flex-1">
          <InkStrikeTitle completed={completedToday} multilineCapable className="text-[13px] leading-5 font-medium">
            <EmojiText text={habit.title} size={14} />
          </InkStrikeTitle>
          <div className="mt-0.5 flex items-center gap-x-2 overflow-hidden whitespace-nowrap text-[11px] leading-4 text-[var(--text-muted)] [&>*]:shrink-0">
            <span className="max-w-28 truncate">
              <FluentEmoji emoji={anchorMeta.emoji} size={13} className="align-[-2px] me-1" />
              {item.labelAr ? (
                <EmojiText text={item.labelAr} size={13} />
              ) : !item.activeAnchor && habit.magnet ? (
                <>
                  <FluentEmoji emoji="🧲" size={13} className="align-[-2px] me-1" />
                  <HabitAnchorLabel link={habit.magnet} />
                </>
              ) : (
                anchorMeta.labelAr
              )}
            </span>
            {!habit.reminderOnly && (
              <span className="font-mono-tabular"><bdi dir="ltr">{slot ? slot.endMin - slot.startMin : habit.durationMin}</bdi> د</span>
            )}
            {habit.reminderOnly && !slot && <span>{reminderLabelAr()}</span>}
            {(dueToday || !skippedReasonAr) && slot ? (
              <span className={`font-mono-tabular text-[var(--dr-aqua)] ${isFallbackSlot ? 'min-w-0 shrink! truncate' : ''}`}>
                {habit.reminderOnly
                  ? reminderLabelAr(slot.startMin)
                  : <><TimeRange from={formatMinutes12h(slot.startMin, language)} to={formatMinutes12h(slot.endMin, language)} /></>}
                {isFallbackSlot ? ' (بديل متاح)' : ''}
              </span>
            ) : null}
          </div>
          {/* The reason gets its own line: touch has no tooltip to read the rest of a cut one. */}
          {!dueToday && skippedReasonAr ? (
            <p className="mt-0.5 line-clamp-2 text-[11px] leading-4 text-[var(--text-muted)]">{skippedReasonAr}</p>
          ) : !slot && isFlexibleUnplaced ? (
            <p className="mt-0.5 line-clamp-2 text-[11px] leading-4 text-amber-300 sun:text-amber-800">{skippedReasonAr ?? 'مرنة (حسب التفرغ)'}</p>
          ) : null}
        </div>
      </div>

      {canUpdateHabit && (
        <GlassButton
          variant="ghost"
          size="icon"
          onClick={() => onEdit(habit)}
          className="shrink-0"
          title={`تعديل ${habit.title}`}
          aria-label={`تعديل ${habit.title}`}
        >
          <Pencil strokeWidth={1.75} className="w-4 h-4" />
        </GlassButton>
      )}
    </m.div>
  );
};
