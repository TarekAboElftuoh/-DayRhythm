import React from 'react';
import type { SuhoorPolicy } from '../../types/rhythm/habits';
import type { HabitYearResult } from '../../engines/rhythm/habitYearCheck';
import { magnetLabelAr } from '../../engines/rhythm/habitMagnet';
import { formatTime24To12h } from '../../engines/prayerEngine';

const BTN = 'min-h-[40px] px-3 rounded-xl border text-xs font-bold cursor-pointer';

/** Asked once, when the habit's time meets Suhoor on any day of the year. */
export const SuhoorAsk: React.FC<{
  days: number;
  onChoose: (policy: SuhoorPolicy) => void;
  onCancel: () => void;
}> = ({ days, onChoose, onCancel }) => (
  <div dir="rtl" role="alertdialog" aria-label="تعارض مع السحور" className="space-y-1.5">
    <p className="text-center text-xs font-bold text-amber-200">يوجد سحور في هذا الوقت ({days} يوماً في السنة)</p>
    <div className="flex justify-center gap-1.5">
      <button type="button" onClick={() => onChoose('allow')} className={`${BTN} border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)]`}>اسمح</button>
      <button type="button" onClick={() => onChoose('skip-fasting')} className={`${BTN} border-white/10 text-zinc-300`}>تخطَّ أيام الصيام</button>
      <button type="button" onClick={onCancel} className={`${BTN} border-white/10 text-zinc-400`}>إلغاء</button>
    </div>
  </div>
);

/** The year check in one fixed-height line: ⛔ with the nearest working choice, or a yellow count. */
export const HabitYearNote: React.FC<{
  year: HabitYearResult | null;
  blocked: boolean;
  onApply: (suggestion: NonNullable<HabitYearResult['suggestion']>) => void;
}> = ({ year, blocked, onApply }) => {
  const suggestion = year?.suggestion;
  const gap = suggestion?.magnet?.offsetMin ?? 0;
  return (
    <div dir="rtl" className="min-h-[40px] flex items-center justify-center gap-2 text-xs" aria-live="polite">
      {blocked ? (
        <>
          <span className="min-w-0 truncate text-rose-400" title={year?.blockedReasonAr ?? undefined}>⛔ {year?.blockedReasonAr}</span>
          {suggestion && (
            <button type="button" onClick={() => onApply(suggestion)} className={`${BTN} shrink-0 border-[var(--dr-aqua)]/50 text-[var(--dr-aqua)]`}>
              {suggestion.magnet
                ? `${magnetLabelAr(suggestion.magnet)} · ${gap} د`
                : formatTime24To12h(suggestion.fixedTime24!, 'ar')}
            </button>
          )}
        </>
      ) : year?.failDays ? (
        <span className="text-amber-300">لن تعمل {year.failDays} يومًا في السنة</span>
      ) : year?.habitClashAr ? (
        <span className="truncate text-amber-300">{year.habitClashAr}</span>
      ) : null}
    </div>
  );
};
