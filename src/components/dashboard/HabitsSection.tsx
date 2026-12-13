import React, { useState } from 'react';
import { glassSurface } from '../ui/sheetTokens';
import { ListTodo, Plus, Pencil } from 'lucide-react';
import { ErrorBoundary } from '../ErrorBoundary';
import { countDueHabits, orderHabitsForDisplay } from '../../engines/rhythm/habitDisplayOrder';
import type { AppLanguage, DynamicHabit, ResolvedHabitPlacement } from '../../types/dayrhythm';
import { DYNAMIC_HABIT_ANCHOR_LABELS, formatDurationAr } from '../../engines/lifeRhythmEngine';
import { magnetLabelAr } from '../../engines/rhythm/habitMagnet';
import { reminderLabelAr } from '../../engines/rhythm/habitReminder';
import { useCompletionHold } from '../../hooks/useCompletionHold';
import { EmojiText } from '../EmojiText';
import { EmptyState } from '../ui/EmptyState';
import { GlassButton } from '../ui/GlassButton';
import { HabitRow } from './HabitRow';

const EMPTY_HABITS: DynamicHabit[] = [];
const EMPTY_RESOLVED_HABITS: ResolvedHabitPlacement[] = [];

export interface HabitsSectionProps {
  language: AppLanguage;
  habits?: DynamicHabit[];
  resolvedHabits?: ResolvedHabitPlacement[];
  canAddHabit: boolean;
  canUpdateHabit: boolean;
  canToggleHabitStatus: boolean;
  onToggleHabitToday?: (habitId: string) => void;
  onToggleHabitStatus?: (habitId: string) => void;
  cardSurface: string;
  /** Day start; the list is sorted from this minute. */
  wakeMin: number;
  showPlannedHabits: boolean;
  setShowPlannedHabits: React.Dispatch<React.SetStateAction<boolean>>;
  onOpenNewHabitModal: () => void;
  onOpenEditHabitModal: (habit: DynamicHabit) => void;
}

export const HabitsSection = React.memo(function HabitsSection({
  language,
  habits = EMPTY_HABITS,
  resolvedHabits = EMPTY_RESOLVED_HABITS,
  canAddHabit,
  canUpdateHabit,
  canToggleHabitStatus,
  onToggleHabitToday,
  onToggleHabitStatus,
  wakeMin,
  showPlannedHabits,
  setShowPlannedHabits,
  onOpenNewHabitModal,
  onOpenEditHabitModal,
}: HabitsSectionProps) {
  const { held, hold, touch } = useCompletionHold();
  const [heldOrder, setHeldOrder] = useState<ReadonlyMap<string, number>>(() => new Map());
  const plannedHabits = habits.filter((h) => h.status === 'planned');
  const dueCount = countDueHabits(resolvedHabits);
  const orderedHabits = orderHabitsForDisplay(resolvedHabits, wakeMin);
  if (held.size > 0) {
    const end = heldOrder.size;
    orderedHabits.sort((a, b) => (heldOrder.get(a.habit.id) ?? end) - (heldOrder.get(b.habit.id) ?? end));
  }

  const toggleHabitToday = onToggleHabitToday && ((id: string) => {
    if (held.size === 0) {
      setHeldOrder(new Map(orderedHabits.map(({ habit }, index) => [habit.id, index])));
    }
    hold(id);
    touch();
    onToggleHabitToday(id);
  });

  return (
    <ErrorBoundary sectionTitle="العادات" compact>
      <section className={`rounded-2xl border p-4 sm:p-5 space-y-3 transition-colors duration-200 focus-within:border-[var(--border-active)] ${glassSurface}`}>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
          <h2 className="text-base font-semibold text-ink flex items-center gap-2">
            <ListTodo strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
            <span>العادات</span>
            {dueCount.total > 0 && (
              <span className="font-mono-tabular text-xs font-medium text-[var(--text-muted)]">
                · <bdi dir="ltr">{dueCount.done}/{dueCount.total}</bdi>
              </span>
            )}
          </h2>
          <div className="flex items-center gap-2">
            {plannedHabits.length > 0 && (
              <GlassButton
                variant={showPlannedHabits ? 'pill-active' : 'pill'}
                size="sm"
                onClick={() => setShowPlannedHabits((v) => !v)}
                aria-pressed={showPlannedHabits}
              >
                عادات مستقبلية (<bdi dir="ltr">{plannedHabits.length}</bdi>)
              </GlassButton>
            )}
            {canAddHabit && (
              <GlassButton variant="primary" size="sm" onClick={onOpenNewHabitModal}>
                <Plus strokeWidth={1.75} className="w-4 h-4" />
                <span>إضافة</span>
              </GlassButton>
            )}
          </div>
        </div>

        {resolvedHabits.length === 0 ? (
          <EmptyState
            icon={ListTodo}
            title="لا عادات مجدولة اليوم"
          />
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]" onPointerDownCapture={touch} onClickCapture={touch}>
            {orderedHabits.map((item) => (
              <HabitRow
                key={item.habit.id}
                item={item}
                language={language}
                canUpdateHabit={canUpdateHabit}
                onToggleToday={toggleHabitToday}
                onEdit={onOpenEditHabitModal}
              />
            ))}
          </div>
        )}

        {showPlannedHabits && plannedHabits.length > 0 && (
          <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
            <div className="text-xs font-semibold text-[var(--text-muted)]">
              عادات بانتظار التفعيل
            </div>
            <div className="divide-y divide-[var(--border-subtle)]" onPointerDownCapture={touch} onClickCapture={touch}>
              {plannedHabits.map((ph) => {
                const anchorMeta = DYNAMIC_HABIT_ANCHOR_LABELS[ph.anchor];
                return (
                  <div key={ph.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="text-ink font-medium truncate">
                        <EmojiText text={ph.title} size={14} />
                      </div>
                      <div className="text-xs text-[var(--text-muted)]">
                        {ph.magnet ? magnetLabelAr(ph.magnet) : anchorMeta.labelAr} · {ph.reminderOnly ? reminderLabelAr() : formatDurationAr(ph.durationMin)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {canToggleHabitStatus && (
                        <GlassButton variant="primary" size="sm" onClick={() => onToggleHabitStatus?.(ph.id)}>
                          تفعيل
                        </GlassButton>
                      )}
                      {canUpdateHabit && (
                        <GlassButton
                          variant="ghost"
                          size="icon"
                          onClick={() => onOpenEditHabitModal(ph)}
                          title={`تعديل ${ph.title}`}
                          aria-label={`تعديل ${ph.title}`}
                        >
                          <Pencil strokeWidth={1.75} className="w-4 h-4" />
                        </GlassButton>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>
    </ErrorBoundary>
  );
});
