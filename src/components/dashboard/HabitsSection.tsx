import React from 'react';
import { m } from 'framer-motion';
import { CheckCircle2, Circle, Plus, Pencil } from 'lucide-react';
import { ErrorBoundary } from '../ErrorBoundary';
import { MotionMaxScope } from '../ui/MotionMaxScope';
import { countDueHabits, orderHabitsForDisplay } from '../../engines/rhythm/habitDisplayOrder';
import { formatMinutes12h } from '../../engines/prayerEngine';
import type { AppLanguage, DynamicHabit, ResolvedHabitPlacement } from '../../types/dayrhythm';
import { DYNAMIC_HABIT_ANCHOR_LABELS } from '../../engines/lifeRhythmEngine';
import { magnetLabelAr } from '../../engines/rhythm/habitMagnet';
import { reminderLabelAr } from '../../engines/rhythm/habitReminder';
import { OverlapAsk } from '../habits/OverlapAsk';
import { FluentEmoji } from '../FluentEmoji';
import { haptic } from '../../services/hapticBridge';
import { EmptyState } from '../ui/EmptyState';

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
  cardSurface,
  wakeMin,
  showPlannedHabits,
  setShowPlannedHabits,
  onOpenNewHabitModal,
  onOpenEditHabitModal,
}: HabitsSectionProps) {
  const plannedHabits = habits.filter((h) => h.status === 'planned');
  const dueCount = countDueHabits(resolvedHabits);
  const orderedHabits = orderHabitsForDisplay(resolvedHabits, wakeMin);
  return (
    <>
          {/* 2. Dynamic Daily Habits */}
          <ErrorBoundary sectionTitle="عادات" compact>
          <section className={`rounded-2xl border p-4 sm:p-5 space-y-3 ${cardSurface}`}>
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--border-subtle)]">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <CheckCircle2 strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
                <span>عادات</span>
                {dueCount.total > 0 && (
                  <span className="font-mono-tabular text-xs font-medium text-zinc-500">
                    · {dueCount.done}/{dueCount.total}
                  </span>
                )}
              </h2>
              <div className="flex items-center gap-2">
                {plannedHabits.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowPlannedHabits((v) => !v)}
                    className="min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-0 px-2.5 py-1 rounded-xl border border-white/[0.08] bg-[var(--bg-surface)] text-xs font-medium text-zinc-300 hover:border-[var(--dr-aqua)]/40 hover:text-[var(--dr-aqua)] cursor-pointer transition-colors"
                  >
                    مستقبلية ({plannedHabits.length})
                  </button>
                )}
                {canAddHabit && (
                  <button
                    type="button"
                    onClick={onOpenNewHabitModal}
                    className="min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-0 px-2.5 py-1 rounded-xl border border-[var(--dr-aqua)]/30 bg-[var(--dr-aqua)]/10 text-[var(--dr-aqua)] text-xs font-semibold flex items-center gap-1 hover:bg-[var(--dr-aqua)]/20 cursor-pointer transition-colors"
                  >
                    <Plus strokeWidth={1.75} className="w-4 h-4" />
                    <span>إضافة</span>
                  </button>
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
                {orderedHabits.map((item) => {
                  const { habit, dueToday, completedToday, skippedReasonAr, slot, isFallbackSlot, isFlexibleUnplaced } = item;
                  const anchorMeta = DYNAMIC_HABIT_ANCHOR_LABELS[item.activeAnchor ?? habit.anchor];
                  return (
                    <m.div
                      key={habit.id}
                      layout="position"
                      transition={{ type: 'spring', stiffness: 380, damping: 34 }}
                      className="py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => { haptic('click'); onToggleHabitToday?.(habit.id); }}
                          aria-label={completedToday ? `إلغاء إنجاز ${habit.title}` : `إنجاز ${habit.title}`}
                          className="min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] -ms-1 flex items-center justify-center rounded-xl cursor-pointer shrink-0 transition-colors hover:bg-white/[0.04]"
                        >
                          {completedToday ? (
                            <CheckCircle2 strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-success)]" />
                          ) : (
                            <Circle strokeWidth={1.75} className="w-4 h-4 text-zinc-500 hover:text-[var(--dr-aqua)]" />
                          )}
                        </button>
                        <div className="min-w-0 flex-1">
                          <div
                            className={`font-medium truncate ${
                              completedToday ? 'line-through text-zinc-500' : 'text-white'
                            }`}
                          >
                            {habit.title}
                          </div>
                          <div className="text-xs text-zinc-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                            <span><FluentEmoji emoji={anchorMeta.emoji} size={13} className="inline-block align-[-2px] me-1" />{item.labelAr ?? (!item.activeAnchor && habit.magnet ? `🧲 ${magnetLabelAr(habit.magnet)}` : anchorMeta.labelAr)}</span>
                            {!habit.reminderOnly && <span>·</span>}
                            {!habit.reminderOnly && <span className="font-mono-tabular">{slot ? slot.endMin - slot.startMin : habit.durationMin} د</span>}
                            {habit.reminderOnly && !slot && <span>· {reminderLabelAr()}</span>}
                            {!dueToday && skippedReasonAr ? (
                              <span className="text-zinc-500">· {skippedReasonAr}</span>
                            ) : slot ? (
                              <span className="font-mono-tabular text-[var(--dr-aqua)]">
                                · {habit.reminderOnly ? reminderLabelAr(slot.startMin) : `${formatMinutes12h(slot.startMin, language)} – ${formatMinutes12h(slot.endMin, language)}`}
                                {isFallbackSlot ? ' (بديل متاح)' : ''}
                              </span>
                            ) : isFlexibleUnplaced ? (
                              <span className="text-amber-300/90">· {skippedReasonAr ?? 'مرنة (حسب التفرغ)'}</span>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      {canUpdateHabit && item.overlapWithId && <OverlapAsk habitId={habit.id} otherId={item.overlapWithId} />}

                      {canUpdateHabit && (
                        <button
                          type="button"
                          onClick={() => onOpenEditHabitModal(habit)}
                          className="min-h-[44px] min-w-[44px] sm:min-h-[34px] sm:min-w-[34px] flex items-center justify-center rounded-xl text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.05] cursor-pointer shrink-0"
                          title={`تعديل ${habit.title}`}
                        >
                          <Pencil strokeWidth={1.75} className="w-4 h-4" />
                        </button>
                      )}
                    </m.div>
                  );
                })}
              </div>
              </MotionMaxScope>
            )}

            {showPlannedHabits && plannedHabits.length > 0 && (
              <div className="pt-2.5 border-t border-[var(--border-subtle)] space-y-2">
                <div className="text-xs font-semibold text-zinc-400">
                  عادات مستقبلية (مؤجلة حتى تفعيلها)
                </div>
                <div className="divide-y divide-[var(--border-subtle)]">
                  {plannedHabits.map((ph) => {
                    const anchorMeta = DYNAMIC_HABIT_ANCHOR_LABELS[ph.anchor];
                    return (
                      <div key={ph.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <div className="text-zinc-300 font-medium truncate">{ph.title}</div>
                          <div className="text-xs text-zinc-500">
                            <FluentEmoji emoji={anchorMeta.emoji} size={13} className="inline-block align-[-2px] me-1" />{ph.magnet ? `🧲 ${magnetLabelAr(ph.magnet)}` : anchorMeta.labelAr} · {ph.reminderOnly ? reminderLabelAr() : `${ph.durationMin} د`}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {canToggleHabitStatus && (
                            <button
                              type="button"
                              onClick={() => onToggleHabitStatus?.(ph.id)}
                              className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 px-2.5 py-1 rounded-xl border border-[var(--dr-aqua)]/35 bg-[var(--dr-aqua)]/10 text-[var(--dr-aqua)] text-xs font-semibold hover:bg-[var(--dr-aqua)]/20 cursor-pointer"
                            >
                              تفعيل
                            </button>
                          )}
                          {canUpdateHabit && (
                            <button
                              type="button"
                              onClick={() => onOpenEditHabitModal(ph)}
                              className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 p-1.5 rounded-xl text-zinc-500 hover:text-zinc-200 flex items-center justify-center cursor-pointer"
                              title={`تعديل ${ph.title}`}
                            >
                              <Pencil strokeWidth={1.75} className="w-4 h-4" />
                            </button>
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
    </>
  );
});
