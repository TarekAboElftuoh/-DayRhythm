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
import { GlassCounter } from '../ui/GlassCounter';
import { FormSection } from '../medications/form/FormSection';
import { HabitRow } from './HabitRow';
import { groupHabitsForDisplay } from '../../engines/rhythm/habitUpcoming';
import { HabitUpcomingButton } from './HabitUpcomingButton';

const EMPTY_HABITS: DynamicHabit[] = [];
const EMPTY_RESOLVED_HABITS: ResolvedHabitPlacement[] = [];

export interface HabitsSectionProps {
  todayIso: string;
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
  nowMinutes?: number;
  showPlannedHabits: boolean;
  setShowPlannedHabits: React.Dispatch<React.SetStateAction<boolean>>;
  onOpenNewHabitModal: () => void;
  onOpenEditHabitModal: (habit: DynamicHabit) => void;
}

export const HabitsSection = React.memo(function HabitsSection({
  todayIso,
  language,
  habits = EMPTY_HABITS,
  resolvedHabits = EMPTY_RESOLVED_HABITS,
  canAddHabit,
  canUpdateHabit,
  canToggleHabitStatus,
  onToggleHabitToday,
  onToggleHabitStatus,
  wakeMin,
  nowMinutes,
  showPlannedHabits,
  setShowPlannedHabits,
  onOpenNewHabitModal,
  onOpenEditHabitModal,
}: HabitsSectionProps) {
  const { held, hold, touch } = useCompletionHold();
  const [heldOrder, setHeldOrder] = useState<ReadonlyMap<string, number>>(() => new Map());
  const plannedHabits = habits.filter((h) => h.status === 'planned');
  const { today, upcoming, later } = groupHabitsForDisplay(resolvedHabits, todayIso);
  const dueCount = countDueHabits(today);
  const orderedHabits = orderHabitsForDisplay(today, wakeMin, undefined, nowMinutes);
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
      <section className={`rounded-2xl border p-4 sm:p-5 transition-colors duration-200 focus-within:border-[var(--border-active)] ${glassSurface}`}>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
          <h2 className="dr-phone-title text-base font-semibold text-ink flex items-center gap-2">
            <ListTodo strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
            <span>العادات</span>
            {dueCount.total > 0 && (
              <span className="font-mono-tabular dr-phone-meta text-[13px] font-medium text-[var(--text-muted)]">
                · <GlassCounter text={`${dueCount.done}/${dueCount.total}`} />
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
                <span>مؤجلة (<bdi dir="ltr">{plannedHabits.length}</bdi>)</span>
              </GlassButton>
            )}
            <div className="flex items-center">
              <HabitUpcomingButton upcoming={upcoming} later={later} canUpdateHabit={canUpdateHabit} onEdit={onOpenEditHabitModal} />
              {canAddHabit && (
                <GlassButton variant="primary" size="icon" onClick={onOpenNewHabitModal} aria-label="إضافة عادة" title="إضافة عادة">
                  <Plus strokeWidth={2} className="w-4 h-4" aria-hidden="true" />
                </GlassButton>
              )}
            </div>
          </div>
        </div>

        <div className="mt-3">
          {today.length === 0 ? (
            <EmptyState
              emoji="🌿"
              title="لا عادات مجدولة اليوم"
              actionLabel={canAddHabit ? 'أضف أول عادة' : undefined}
              onAction={canAddHabit ? onOpenNewHabitModal : undefined}
              compact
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
        </div>

        <FormSection show={showPlannedHabits && plannedHabits.length > 0}>
          <div className="mt-3 pt-2 border-t border-[var(--border-subtle)] space-y-2">
            <div className="divide-y divide-[var(--border-subtle)]" onPointerDownCapture={touch} onClickCapture={touch}>
              {plannedHabits.map((ph) => {
                const anchorMeta = DYNAMIC_HABIT_ANCHOR_LABELS[ph.anchor];
                return (
                  <div key={ph.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="text-ink text-[13px] font-medium leading-5 [overflow-wrap:anywhere]">
                        <bdi dir="auto"><EmojiText text={ph.title} size={14} /></bdi>
                      </div>
                      <div className="text-[11px] leading-4 text-[var(--text-muted)]">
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
        </FormSection>
      </section>
    </ErrorBoundary>
  );
});
