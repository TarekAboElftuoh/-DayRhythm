import React from 'react';
import { Trash2, Palette, ChevronDown, ChevronUp } from 'lucide-react';
import { formatMinutes12h } from '../../engines/prayerEngine';
import type { DashboardController } from './useDashboardController';
import { FluentEmoji } from '../FluentEmoji';
import { TimeText } from '../ui/TimeText';

export const CreativeAndGmailSection: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    language, onOpenAssistantWithPrompt, creativePlacements, onToggleCreativeToday, onDeleteCreativeActivity, cardSurface, showAllCreative, setShowAllCreative, setPendingCreativeCalendarConfirm,
  } = d;
  if (creativePlacements.length === 0) return null;

  return (
    <section className={`rounded-2xl border p-4 sm:p-5 space-y-3 ${cardSurface}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
        <h2 className="text-sm font-semibold text-ink flex items-center gap-2">
          <Palette strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
          <span>الأنشطة والهوايات</span>
          <span className="font-mono-tabular text-xs font-medium text-[var(--text-muted)]">
            · <bdi dir="ltr">{creativePlacements.length}</bdi>
          </span>
        </h2>
        <button
          type="button"
          onClick={() =>
            onOpenAssistantWithPrompt(
              'ساعدني في إضافة نشاط إبداعي أو تعديله وتحديد تكراره ومدته'
            )
          }
          className="min-h-[44px] pointer-fine:sm:min-h-[34px] px-2 text-xs text-[var(--dr-aqua)] hover:underline font-medium dr-press dr-press--chip cursor-pointer"
        >
          تعديل عبر <bdi dir="ltr">Gemini</bdi>
        </button>
      </div>

      <div className="divide-y divide-[var(--border-subtle)] sun:divide-hairline">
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
                  <div className="flex items-center gap-2 min-w-0">
                    <FluentEmoji emoji={activity.emoji} size={20} className="shrink-0" />
                    <div className="min-w-0">
                      <div className="font-semibold text-ink truncate">
                        {activity.name}
                      </div>
                      <div className="text-xs text-[var(--text-muted)] font-mono-tabular">
                        <bdi dir="ltr">{sessionsInPeriod}/{goalInPeriod}</bdi> {periodLabelAr} · <bdi dir="ltr">{activity.sessionMinutes}</bdi> د
                        {activity.expiresOnDate && <> · حتى <bdi dir="ltr">{activity.expiresOnDate}</bdi></>}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onToggleCreativeToday(activity.id)}
                      aria-pressed={doneToday}
                      className={`min-h-[44px] pointer-fine:sm:min-h-[34px] px-2 py-1 rounded-xl text-xs font-semibold dr-press dr-press--chip cursor-pointer inline-flex items-center gap-1 ${
                        doneToday
                          ? 'border border-[var(--dr-success)]/40 bg-[var(--dr-success)]/12 text-[var(--dr-success)]'
                          : 'border border-[var(--border-subtle)] text-ink hover:border-[var(--dr-aqua)]/45 hover:text-[var(--dr-aqua)]'
                      }`}
                    >
                      {doneToday ? 'تم التسجيل' : 'تسجيل'}
                    </button>
                    {suggestedSlot && !doneToday && (
                      <button
                        type="button"
                        onClick={() => setPendingCreativeCalendarConfirm(placement)}
                        className="min-h-[44px] pointer-fine:sm:min-h-[34px] px-2 py-1 rounded-xl border border-[var(--dr-aqua)]/35 bg-[var(--dr-aqua)]/10 text-[var(--dr-aqua)] text-xs font-semibold hover:bg-[var(--dr-aqua)]/20 dr-press dr-press--chip cursor-pointer"
                      >
                        تثبيت <TimeText value={formatMinutes12h(suggestedSlot.startMin, language)} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteCreativeActivity(activity.id)}
                      className="flex items-center justify-center min-h-[44px] min-w-[44px] pointer-fine:sm:min-h-[34px] pointer-fine:sm:min-w-[34px] p-2 rounded-xl text-[var(--text-muted)] hover:text-[var(--status-danger)] dr-press dr-press--chip cursor-pointer"
                      title={`حذف ${activity.name}`}
                    >
                      <Trash2 strokeWidth={1.75} className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="h-1 w-full rounded-full bg-[var(--border-subtle)] overflow-hidden">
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
          aria-expanded={showAllCreative}
          className="w-full min-h-[44px] pointer-fine:sm:min-h-[34px] pt-2 border-t border-[var(--border-subtle)] text-xs text-[var(--text-muted)] hover:text-[var(--dr-aqua)] flex items-center justify-center gap-1 dr-press dr-press--chip cursor-pointer"
        >
          {showAllCreative ? (
            <>
              <span>عرض أقل</span>
              <ChevronUp strokeWidth={1.75} className="w-4 h-4" />
            </>
          ) : (
            <>
              <span>عرض الكل (<bdi dir="ltr">{creativePlacements.length}</bdi>)</span>
              <ChevronDown strokeWidth={1.75} className="w-4 h-4" />
            </>
          )}
        </button>
      )}
    </section>
  );
};
