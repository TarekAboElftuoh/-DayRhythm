import React from 'react';
import type { SuhoorPolicy } from '../../types/rhythm/habits';
import { FluentEmoji } from '../FluentEmoji';
import { suggestionLabelAr, type HabitYearResult } from '../../engines/rhythm/habitYearCheck';

const BTN = 'dr-press dr-press--chip min-h-[44px] px-3 rounded-xl border text-xs font-bold cursor-pointer';

/** Asked once, when the habit's time meets Suhoor on any day of the year. */
export const SuhoorAsk: React.FC<{
  days: number;
  onChoose: (policy: SuhoorPolicy) => void;
  onCancel: () => void;
}> = ({ days, onChoose, onCancel }) => (
  <div dir="rtl" role="alertdialog" aria-label="تعارض مع السحور" className="space-y-1.5">
    <p className="text-center text-xs font-bold text-amber-200">يوجد سحور في هذا الوقت (<bdi dir="ltr">{days}</bdi> يوماً في السنة)</p>
    <div className="flex justify-center gap-1.5">
      <button type="button" onClick={() => onChoose('allow')} className={`${BTN} border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)]`}>اسمح</button>
      <button type="button" onClick={() => onChoose('skip-fasting')} className={`${BTN} border-hairline text-zinc-300`}>تخطَّ أيام الصيام</button>
      <button type="button" onClick={onCancel} className={`${BTN} border-hairline text-zinc-400`}>إلغاء</button>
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
    <div dir="rtl" className="min-h-[44px] flex items-center justify-center gap-2 text-xs" aria-live="polite">
      {blocked ? (
        <>
          <span className="min-w-0 line-clamp-3 text-rose-400" title={year?.blockedReasonAr ?? undefined}><FluentEmoji emoji="⛔" size={13} className="align-[-2px] me-1" />{year?.blockedReasonAr}</span>
          {suggestion && (
            <button type="button" onClick={() => onApply(suggestion)} className={`${BTN} shrink-0 border-[var(--dr-aqua)]/50 text-[var(--dr-aqua)]`}>
              {suggestionLabelAr(suggestion)}
            </button>
          )}
        </>
      ) : year?.failDays ? (
        <span className="min-w-0 line-clamp-2 text-amber-300 sun:text-amber-700" title={formatBlockerBreakdown(year)}>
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
        <span className="min-w-0 line-clamp-2 text-amber-300 sun:text-amber-700">{year.habitClashAr}</span>
      ) : year && year.dueDays > 0 ? (
        year.shrunkDays > 0 ? (
          <span className="min-w-0 line-clamp-2 text-amber-300 sun:text-amber-700">
            تعمل طوال السنة — تتقلص مرونياً في <bdi dir="ltr">{year.shrunkDays}</bdi> يوم (بحد أدنى <bdi dir="ltr">{year.minShrunkDuration}</bdi> د)
          </span>
        ) : (
          <span className="min-w-0 line-clamp-2 text-[var(--dr-aqua)] sun:text-teal-700">
            تعمل بكامل مدتها طوال السنة (<bdi dir="ltr">{year.dueDays}/{year.dueDays}</bdi> يوم)
          </span>
        )
      ) : null}
    </div>
  );
};
