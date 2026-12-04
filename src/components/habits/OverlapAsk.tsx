import React from 'react';
import type { DynamicHabit } from '../../types/dayrhythm';
import { canOverlap, HABIT_OVERLAP_EVENT, type HabitOverlapDetail } from '../../engines/rhythm/habitOverlap';
import { haptic } from '../../services/hapticBridge';

const send = (detail: HabitOverlapDetail) => {
  haptic('click');
  window.dispatchEvent(new CustomEvent<HabitOverlapDetail>(HABIT_OVERLAP_EVENT, { detail }));
};

/** Shown beside "يتداخل مع «…»": allows the two habits to share their time. */
export const OverlapAsk: React.FC<{ habitId: string; otherId: string }> = ({ habitId, otherId }) => (
  <button
    type="button"
    // The unplaced row starts a drag on press: this button must not.
    onPointerDown={(e) => e.stopPropagation()}
    onClick={() => send({ habitId, otherId, allow: true })}
    className="min-h-[40px] shrink-0 rounded-xl border border-[var(--dr-aqua)]/50 bg-[var(--dr-aqua)]/10 px-3 text-xs font-bold text-[var(--dr-aqua)] cursor-pointer"
  >
    السماح بالتداخل
  </button>
);

/** The habit's allowed pairs; tapping one removes the permission from both. */
export const OverlapPairs: React.FC<{ habit: DynamicHabit; habits: DynamicHabit[] }> = ({ habit, habits }) => {
  const partners = habits.filter((h) => h.id !== habit.id && canOverlap(habit, h));
  if (partners.length === 0) return null;
  return (
    <div dir="rtl" className="flex flex-wrap justify-center gap-1.5">
      {partners.map((p) => (
        <button
          key={p.id}
          type="button"
          aria-label={`إلغاء التداخل مع ${p.title}`}
          onClick={() => send({ habitId: habit.id, otherId: p.id, allow: false })}
          className="min-h-[40px] max-w-full truncate rounded-xl border border-white/10 px-3 text-xs text-zinc-300 cursor-pointer"
        >
          🔗 يتداخل مع «{p.title}» ✕
        </button>
      ))}
    </div>
  );
};
