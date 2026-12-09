import React from 'react';
import { Check, Trash2, Palette, ChevronDown, ChevronUp } from 'lucide-react';
import { formatMinutes12h } from '../../engines/prayerEngine';
import type { DashboardController } from './useDashboardController';
import { FluentEmoji } from '../FluentEmoji';

export const CreativeAndGmailSection: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    language, onOpenAssistantWithPrompt, creativePlacements, onToggleCreativeToday, onDeleteCreativeActivity, cardSurface, showAllCreative, setShowAllCreative, setPendingCreativeCalendarConfirm,
  } = d;
  return (
    <>
          {/* 3. Creative Activities & Hobbies (Shown only when non-empty) */}
          {creativePlacements.length > 0 && (
            <section className={`rounded-2xl border p-4 sm:p-5 space-y-3 ${cardSurface}`}>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-white/[0.07]">
                <h2 className="text-sm font-bold text-white flex items-center gap-2">
                  <Palette strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
                  <span>الأنشطة والهوايات</span>
                  <span className="font-mono-tabular text-xs font-medium text-zinc-500">
                    · {creativePlacements.length}
                  </span>
                </h2>
                <button
                  type="button"
                  onClick={() =>
                    onOpenAssistantWithPrompt(
                      'عاوز أضيف أو أعدّل نشاط إبداعي / هواية جديدة في أوقاتي الفاضية — حدد معايا التكرار (يومي أو أسبوعي أو شهري) وهل هو مؤقت أم مستمر.'
                    )
                  }
                  className="min-h-[44px] sm:min-h-[34px] px-2 text-xs text-[var(--dr-aqua)] hover:underline font-medium cursor-pointer"
                >
                  تعديل بـ Gemini
                </button>
              </div>

              <div className="divide-y divide-white/[0.06]">
                {(showAllCreative ? creativePlacements : creativePlacements.slice(0, 4)).map(
                  (placement) => {
                    const {
                      activity,
                      sessionsInPeriod,
                      goalInPeriod,
                      periodLabelAr,
                      doneToday,
                      suggestedSlot,
                    } = placement;
                    const pct = Math.min(
                      100,
                      Math.round((sessionsInPeriod / Math.max(1, goalInPeriod)) * 100)
                    );
                    return (
                      <div key={activity.id} className="py-3 space-y-2 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <FluentEmoji emoji={activity.emoji} size={20} className="shrink-0" />
                            <div className="min-w-0">
                              <div className="font-semibold text-white truncate">
                                {activity.name}
                              </div>
                              <div className="text-xs text-zinc-500 font-mono-tabular">
                                {sessionsInPeriod}/{goalInPeriod} {periodLabelAr} · {activity.sessionMinutes} د
                                {activity.expiresOnDate ? ` · حتى ${activity.expiresOnDate}` : ''}
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onToggleCreativeToday(activity.id)}
                              className={`min-h-[44px] sm:min-h-[34px] px-2.5 py-1 rounded-xl text-xs font-semibold cursor-pointer transition-colors inline-flex items-center gap-1 ${
                                doneToday
                                  ? 'border border-[var(--dr-success)]/40 bg-[var(--dr-success)]/12 text-[var(--dr-success)]'
                                  : 'border border-white/10 text-zinc-200 hover:border-[var(--dr-aqua)]/45 hover:text-[var(--dr-aqua)]'
                              }`}
                            >
                              {doneToday ? (
                                <>
                                  <span>تم</span>
                                  <Check size={16} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
                                </>
                              ) : (
                                'تسجيل'
                              )}
                            </button>
                            {suggestedSlot && !doneToday && (
                              <button
                                type="button"
                                onClick={() => setPendingCreativeCalendarConfirm(placement)}
                                className="min-h-[44px] sm:min-h-[34px] px-2.5 py-1 rounded-xl border border-[var(--dr-aqua)]/35 bg-[var(--dr-aqua)]/10 text-[var(--dr-aqua)] text-xs font-semibold hover:bg-[var(--dr-aqua)]/20 cursor-pointer"
                              >
                                تثبيت {formatMinutes12h(suggestedSlot.startMin, language)}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onDeleteCreativeActivity(activity.id)}
                              className="flex items-center justify-center min-h-[44px] min-w-[44px] sm:min-h-[34px] sm:min-w-[34px] p-1.5 rounded-xl text-zinc-500 hover:text-rose-400 cursor-pointer"
                              title={`حذف ${activity.name}`}
                            >
                              <Trash2 strokeWidth={1.75} className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        <div className="h-1 w-full rounded-full bg-white/[0.06] overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-[width,background-color] ${
                              doneToday ? 'bg-[var(--dr-success)]' : 'bg-[var(--dr-aqua)]/80'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  }
                )}
              </div>

              {creativePlacements.length > 4 && (
                <button
                  type="button"
                  onClick={() => setShowAllCreative((v) => !v)}
                  className="w-full min-h-[44px] sm:min-h-[34px] pt-2 border-t border-white/[0.07] text-xs text-zinc-400 hover:text-[var(--dr-aqua)] flex items-center justify-center gap-1 cursor-pointer"
                >
                  {showAllCreative ? (
                    <>
                      <span>أقل</span>
                      <ChevronUp strokeWidth={1.75} className="w-4 h-4" />
                    </>
                  ) : (
                    <>
                      <span>عرض الكل ({creativePlacements.length})</span>
                      <ChevronDown strokeWidth={1.75} className="w-4 h-4" />
                    </>
                  )}
                </button>
              )}
            </section>
          )}

    </>
  );
};
