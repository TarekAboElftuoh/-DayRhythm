import React from 'react';
import { glassSurface } from '../ui/sheetTokens';
import { CheckCircle2, Plus, Pencil } from 'lucide-react';
import { ErrorBoundary } from '../ErrorBoundary';
import { MotionMaxScope } from '../ui/MotionMaxScope';
import { countDueHabits, orderHabitsForDisplay } from '../../engines/rhythm/habitDisplayOrder';
import type { AppLanguage, DynamicHabit, ResolvedHabitPlacement } from '../../types/dayrhythm';
import { DYNAMIC_HABIT_ANCHOR_LABELS } from '../../engines/lifeRhythmEngine';
import { magnetLabelAr } from '../../engines/rhythm/habitMagnet';
import { reminderLabelAr } from '../../engines/rhythm/habitReminder';
import { useCompletionHold } from '../../hooks/useCompletionHold';
import { EmojiText } from '../EmojiText';
import { FluentEmoji } from '../FluentEmoji';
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
  const { held, hold, release } = useCompletionHold();
  const plannedHabits = habits.filter((h) => h.status === 'planned');
  const dueCount = countDueHabits(resolvedHabits);
  const orderedHabits = orderHabitsForDisplay(resolvedHabits, wakeMin, held);

  return (
    <ErrorBoundary sectionTitle="عادات" compact>
      <section className={`rounded-2xl border p-4 sm:p-5 space-y-3 transition-colors duration-200 focus-within:border-[var(--border-active)] ${glassSurface}`}>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--border-subtle)]">
          <h2 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
            <CheckCircle2 strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
            <span>عادات</span>
            {dueCount.total > 0 && (
              <span className="font-mono-tabular text-xs font-medium text-[var(--text-muted)]">
                · {dueCount.done}/{dueCount.total}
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
                مستقبلية ({plannedHabits.length})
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
            icon={CheckCircle2}
            title="لا توجد عادات حالية مفعّلة اليوم — أضف عادة لتتكيّف تلقائياً مع أوقاتك الفاضية."
          />
        ) : (
          <MotionMaxScope>
            <div className="divide-y divide-[var(--border-subtle)]">
              {orderedHabits.map((item) => (
                <HabitRow
                  key={item.habit.id}
                  item={item}
                  language={language}
                  canUpdateHabit={canUpdateHabit}
                  onToggleToday={onToggleHabitToday}
                  onCompleted={hold}
                  onReopened={release}
                  onEdit={onOpenEditHabitModal}
                />
              ))}
            </div>
          </MotionMaxScope>
        )}

        {showPlannedHabits && plannedHabits.length > 0 && (
          <div className="pt-2.5 border-t border-[var(--border-subtle)] space-y-2">
            <div className="text-xs font-semibold text-[var(--text-muted)]">
              عادات مستقبلية (مؤجلة حتى تفعيلها)
            </div>
            <div className="divide-y divide-[var(--border-subtle)]">
              {plannedHabits.map((ph) => {
                const anchorMeta = DYNAMIC_HABIT_ANCHOR_LABELS[ph.anchor];
                return (
                  <div key={ph.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="text-[var(--text-primary)] font-medium truncate">
                        <EmojiText text={ph.title} size={14} />
                      </div>
                      <div className="text-xs text-[var(--text-muted)]">
                        <FluentEmoji emoji={anchorMeta.emoji} size={13} className="align-[-2px] me-1" />
                        {ph.magnet ? (
                          <>
                            <FluentEmoji emoji="🧲" size={13} className="align-[-2px] me-1" />
                            {magnetLabelAr(ph.magnet)}
                          </>
                        ) : (
                          anchorMeta.labelAr
                        )} · {ph.reminderOnly ? reminderLabelAr() : `${ph.durationMin} د`}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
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
