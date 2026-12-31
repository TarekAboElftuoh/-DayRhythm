import React from 'react';
import type { SuhoorPolicy } from '../../types/rhythm/habits';
import { FluentEmoji } from '../FluentEmoji';
import { suggestionLabelAr, type HabitYearResult } from '../../engines/rhythm/habitYearCheck';

const BTN = 'dr-press min-h-[44px] px-3 rounded-xl border text-[13px] font-semibold cursor-pointer';

/** Asked once, when the habit's time meets Suhoor on any day of the year. */
export const SuhoorAsk: React.FC<{
  days: number;
  onChoose: (policy: SuhoorPolicy) => void;
  onCancel: () => void;
}> = ({ days, onChoose, onCancel }) => (
  <div dir="rtl" role="alertdialog" aria-label="تعارض مع السحور" className="space-y-1.5 border-t border-hairline pt-2 text-[13px]">
    <p className="text-center font-semibold text-[var(--dr-warning-ink)]">يوجد سحور في هذا الوقت (<bdi dir="ltr">{days}</bdi> يوماً في السنة)</p>
    <div className="flex justify-center gap-1.5">
      <button type="button" onClick={() => onChoose('allow')} className={`${BTN} glass-btn`}>اسمح</button>
      <button type="button" onClick={() => onChoose('skip-fasting')} className={`${BTN} glass-btn`}>تخطَّ أيام الصيام</button>
      <button type="button" onClick={onCancel} className={`${BTN} glass-btn`}>إلغاء</button>
    </div>
  </div>
);

function formatBlockerBreakdown(year: HabitYearResult): string | undefined {
  const entries = Object.entries(year.blockerCounts ?? {}).sort((a, b) => b[1] - a[1]);
  if (entries.length === 0) return year.topBlockerLabel;
  return entries.map(([label, count]) => `${label} (${count})`).join(' · ');
}

/** The year check in one fixed-height line: ⛔ with the nearest working choice, or a yellow count. */
export const HabitYearNote: React.FC<{
  year: HabitYearResult | null;
  blocked: boolean;
  onApply: (suggestion: NonNullable<HabitYearResult['suggestion']>) => void;
}> = ({ year, blocked, onApply }) => {
  const suggestion = year?.suggestion;
  return (
    <div dir="rtl" className="min-h-12 flex items-center justify-center gap-2 border-t border-hairline pt-1 text-[13px] font-medium" aria-live="polite">
      {blocked ? (
        <>
          <span className="min-w-0 flex-1 line-clamp-3 text-[var(--dr-danger-ink)]" title={year?.blockedReasonAr ?? undefined}><FluentEmoji emoji="⛔" size={13} className="align-[-2px] me-1" />{year?.blockedReasonAr}</span>
          {suggestion && (
            <button type="button" onClick={() => onApply(suggestion)} className={`${BTN} shrink-0 glass-btn text-[var(--dr-ink-on-wash)]!`}>
              {suggestionLabelAr(suggestion)}
            </button>
          )}
        </>
      ) : year?.failDays ? (
        <span className="min-w-0 line-clamp-2 text-[var(--dr-warning-ink)]" title={formatBlockerBreakdown(year)}>
          {year.topBlockerLabel ? (
            <>
              <bdi dir="ltr">{year.failDays}</bdi> يوم تتعارض مع {year.topBlockerLabel}
            </>
          ) : (
            <>
              لن تعمل <bdi dir="ltr">{year.failDays}</bdi> يومًا في السنة
            </>
          )}
        </span>
      ) : year?.habitClashAr ? (
        <span className="min-w-0 line-clamp-2 text-[var(--dr-warning-ink)]">{year.habitClashAr}</span>
      ) : year && year.dueDays > 0 ? (
        year.shrunkDays > 0 ? (
          <span className="min-w-0 line-clamp-2 text-[var(--dr-warning-ink)]">
            تعمل طوال السنة — تتقلص مرونياً في <bdi dir="ltr">{year.shrunkDays}</bdi> يوم (بحد أدنى <bdi dir="ltr">{year.minShrunkDuration}</bdi> د)
          </span>
        ) : (
          <span className="min-w-0 line-clamp-2 text-[var(--dr-ink-on-wash)]">
            تعمل بكامل مدتها طوال السنة (<bdi dir="ltr">{year.dueDays}/{year.dueDays}</bdi> يوم)
          </span>
        )
      ) : null}
    </div>
  );
};
