import React, { useRef } from 'react';
import { m } from 'framer-motion';
import { CheckCircle2, Circle, Pencil } from 'lucide-react';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { DYNAMIC_HABIT_ANCHOR_LABELS } from '../../engines/lifeRhythmEngine';
import { magnetLabelAr } from '../../engines/rhythm/habitMagnet';
import { reminderLabelAr } from '../../engines/rhythm/habitReminder';
import { haptic } from '../../services/hapticBridge';
import type { AppLanguage, DynamicHabit, ResolvedHabitPlacement } from '../../types/dayrhythm';
import { useSweep } from '../../hooks/useSweep';
import { EmojiText } from '../EmojiText';
import { FluentEmoji } from '../FluentEmoji';
import { GlassButton } from '../ui/GlassButton';

const HABIT_LAYOUT_SPRING = { type: 'spring' as const, stiffness: 420, damping: 38, mass: 0.9 };
const CHECK_POP_SPRING = { type: 'spring' as const, stiffness: 700, damping: 24 };

export interface HabitRowProps {
  item: ResolvedHabitPlacement;
  language: AppLanguage;
  canUpdateHabit: boolean;
  onToggleToday?: (habitId: string) => void;
  onCompleted?: (habitId: string) => void;
  onReopened?: (habitId: string) => void;
  onEdit: (habit: DynamicHabit) => void;
}

export const HabitRow: React.FC<HabitRowProps> = ({
  item, language, canUpdateHabit, onToggleToday, onCompleted, onReopened, onEdit,
}) => {
  const { habit, dueToday, completedToday, skippedReasonAr, slot, isFallbackSlot, isFlexibleUnplaced } = item;
  const anchorMeta = DYNAMIC_HABIT_ANCHOR_LABELS[item.activeAnchor ?? habit.anchor];
  const { ref: sweepRef, fireSweep } = useSweep<HTMLDivElement>();
  const toggledRef = useRef(false);

  const handleToggle = () => {
    toggledRef.current = true;
    haptic('click');
    if (!completedToday) {
      fireSweep();
      onCompleted?.(habit.id);
    } else {
      onReopened?.(habit.id);
    }
    onToggleToday?.(habit.id);
  };

  return (
    <m.div
      ref={sweepRef}
      layout="position"
      transition={HABIT_LAYOUT_SPRING}
      className="relative overflow-hidden py-2.5 flex items-center justify-between gap-3 text-xs"
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <GlassButton
          variant="ghost"
          size="icon"
          onClick={handleToggle}
          aria-label={completedToday ? `إلغاء إنجاز ${habit.title}` : `إنجاز ${habit.title}`}
          className="-ms-1 shrink-0"
        >
          <m.span
            key={String(completedToday)}
            initial={toggledRef.current ? { scale: 0.6 } : false}
            animate={{ scale: 1 }}
            transition={CHECK_POP_SPRING}
            className="inline-flex"
          >
            {completedToday ? (
              <CheckCircle2 strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-success)]" />
            ) : (
              <Circle strokeWidth={1.75} className="w-4 h-4 text-[var(--text-muted)] hover:text-[var(--dr-aqua)]" />
            )}
          </m.span>
        </GlassButton>
        <div className="min-w-0 flex-1">
          <div className={`font-medium truncate ${completedToday ? 'line-through text-[var(--text-muted)]' : 'text-[var(--text-primary)]'}`}>
            <EmojiText text={habit.title} size={14} />
          </div>
          <div className="text-xs text-[var(--text-muted)] flex flex-wrap items-center gap-1.5 mt-0.5">
            <span>
              <FluentEmoji emoji={anchorMeta.emoji} size={13} className="align-[-2px] me-1" />
              {item.labelAr ? (
                <EmojiText text={item.labelAr} size={13} />
              ) : !item.activeAnchor && habit.magnet ? (
                <>
                  <FluentEmoji emoji="🧲" size={13} className="align-[-2px] me-1" />
                  {magnetLabelAr(habit.magnet)}
                </>
              ) : (
                anchorMeta.labelAr
              )}
            </span>
            {!habit.reminderOnly && <span>·</span>}
            {!habit.reminderOnly && (
              <span className="font-mono-tabular">{slot ? slot.endMin - slot.startMin : habit.durationMin} د</span>
            )}
            {habit.reminderOnly && !slot && <span>· {reminderLabelAr()}</span>}
            {!dueToday && skippedReasonAr ? (
              <span className="text-[var(--text-muted)]">· {skippedReasonAr}</span>
            ) : slot ? (
              <span className="font-mono-tabular text-[var(--dr-aqua)]">
                · {habit.reminderOnly
                  ? reminderLabelAr(slot.startMin)
                  : `${formatMinutes12h(slot.startMin, language)} – ${formatMinutes12h(slot.endMin, language)}`}
                {isFallbackSlot ? ' (بديل متاح)' : ''}
              </span>
            ) : isFlexibleUnplaced ? (
              <span className="text-amber-300 [html.theme-sun_&]:text-amber-800">· {skippedReasonAr ?? 'مرنة (حسب التفرغ)'}</span>
            ) : null}
          </div>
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
