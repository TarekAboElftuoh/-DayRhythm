import React from 'react';
import { Check, Plus } from 'lucide-react';
import { formatMinutes12h } from '../../engines/prayerEngine';
import type { FocusSanctuaryConflict } from '../../engines/focus/focusSanctuary';
import type { FocusOutcome, FocusSession } from '../../types/dayrhythm';

const OUTCOME_OPTIONS: readonly { value: FocusOutcome; labelAr: string }[] = [
  { value: 'completed', labelAr: 'مكتمل' },
  { value: 'partial', labelAr: 'جزئي' },
  { value: 'abandoned', labelAr: 'لم يكتمل' },
];

interface FocusSanctuaryBannerProps {
  conflict: FocusSanctuaryConflict;
  onShortenToFit: (minutes: number) => void;
  onStartAfter: () => void;
}

export const FocusSanctuaryBanner: React.FC<FocusSanctuaryBannerProps> = ({
  conflict,
  onShortenToFit,
  onStartAfter,
}) => {
  const resumeLabel = formatMinutes12h(conflict.resumeAfterMin, 'ar');
  return (
    <div className="mb-4 rounded-2xl border border-amber-400/35 bg-amber-400/[0.08] p-3 text-xs text-[var(--text-primary)]">
      <div className="font-semibold text-amber-300 [html.theme-sun_&]:text-amber-700">
        {conflict.minutesUntilStart === 0
          ? `${conflict.labelAr} نشطة الآن`
          : `تتعارض الجلسة مع ${conflict.labelAr} (بعد ${conflict.minutesUntilStart} د)`}
      </div>
      <p className="mt-1 text-[11px] text-[var(--text-muted)]">
        لا يتم تجاوز أوقات الصلاة أو النوم — اختر تقليص الجلسة أو البدء بعد انتهاء الوقت.
      </p>
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        {conflict.canShortenToFit && (
          <button
            type="button"
            onClick={() => onShortenToFit(conflict.shortenedMinutes)}
            className="min-h-[44px] flex-1 rounded-xl bg-[var(--dr-aqua)] px-3 py-2 text-xs font-semibold text-black transition-opacity duration-150 hover:opacity-90 cursor-pointer"
          >
            تقليص إلى {conflict.shortenedMinutes} د
          </button>
        )}
        <button
          type="button"
          onClick={onStartAfter}
          className="min-h-[44px] flex-1 rounded-xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 hover:border-white/25 [html.theme-sun_&]:hover:border-black/25 cursor-pointer"
        >
          البدء بعد {resumeLabel}
        </button>
      </div>
    </div>
  );
};

interface FocusActiveStripProps {
  session: FocusSession;
  elapsedMinutes: number;
  onExtend5: () => void;
  onComplete: () => void;
}

export const FocusActiveStrip: React.FC<FocusActiveStripProps> = ({
  session,
  elapsedMinutes,
  onExtend5,
  onComplete,
}) => (
  <div className="mb-4 flex items-center justify-between gap-2 rounded-2xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs">
    <div className="min-w-0">
      <div className="truncate font-semibold text-[var(--text-primary)]">{session.title}</div>
      <div className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
        المنقضي {elapsedMinutes} / {session.plannedMinutes} د · {session.phase === 'running' ? 'قيد التشغيل' : 'متوقف مؤقتاً'}
      </div>
    </div>
    <div className="flex shrink-0 items-center gap-1.5">
      <button
        type="button"
        onClick={onExtend5}
        className="flex min-h-[44px] items-center gap-1 rounded-xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] px-2.5 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:border-[var(--dr-aqua)] cursor-pointer"
        aria-label="إضافة 5 دقائق"
      >
        <Plus className="h-3.5 w-3.5" />
        <bdi dir="ltr">+5</bdi>
      </button>
      <button
        type="button"
        onClick={onComplete}
        className="flex min-h-[44px] items-center gap-1 rounded-xl border border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 px-2.5 text-xs font-semibold text-[var(--dr-aqua)] transition-colors duration-150 cursor-pointer"
      >
        <Check className="h-3.5 w-3.5" />
        إنهاء
      </button>
    </div>
  </div>
);

interface FocusOutcomeStripProps {
  session: FocusSession;
  onSelectOutcome: (outcome: FocusOutcome) => void;
}

export const FocusOutcomeStrip: React.FC<FocusOutcomeStripProps> = ({ session, onSelectOutcome }) => (
  <div className="mb-4 rounded-2xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] p-3 text-xs">
    <div className="flex items-center justify-between gap-2">
      <span className="truncate font-semibold text-[var(--text-primary)]">{session.title}</span>
      <span className="font-mono-tabular shrink-0 text-[11px] text-[var(--dr-aqua)]">
        الفعلي: {session.elapsedMinutes} د
      </span>
    </div>
    <div className="mt-2 grid grid-cols-3 gap-1.5">
      {OUTCOME_OPTIONS.map((opt) => {
        const active = session.outcome === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onSelectOutcome(opt.value)}
            className={`min-h-[44px] rounded-xl border px-2 text-xs font-semibold transition-colors duration-150 cursor-pointer ${
              active
                ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)]'
                : 'border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {opt.labelAr}
          </button>
        );
      })}
    </div>
  </div>
);
