import React from 'react';
import { Plus } from 'lucide-react';
import { formatMinutes12h } from '../../engines/prayerEngine';
import type { FocusSanctuaryConflict } from '../../engines/focus/focusSanctuary';
import type { FocusOutcome, FocusSession } from '../../types/dayrhythm';
import { CHOICE_OFF, CHOICE_ON } from '../ui/choiceStyles';
import { TruncatedTitle } from '../ui/TruncatedTitle';
import { GlassButton } from '../ui/GlassButton';
import { TimeText } from '../ui/TimeText';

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
    <div className="mb-3 rounded-2xl border border-[var(--dr-warning)]/30 bg-[var(--dr-warning)]/8 p-3 dr-phone-meta text-xs text-ink">
      <div className="text-[13px] font-bold text-[var(--dr-warning-ink)]">
        {conflict.minutesUntilStart === 0
          ? `${conflict.labelAr} نشطة الآن`
          : <>تتعارض الجلسة مع {conflict.labelAr} (بعد <bdi dir="ltr">{conflict.minutesUntilStart}</bdi> د)</>}
      </div>
      <p className="mt-1 dr-phone-meta text-[11px] text-[var(--text-muted)]">
        لا تتجاوز الجلسة أوقات الصلاة أو النوم، قلّصها أو ابدأ بعد انتهاء الوقت
      </p>
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        {conflict.canShortenToFit && (
          <GlassButton
            variant="primary"
            onClick={() => onShortenToFit(conflict.shortenedMinutes)}
            className="flex-1"
          >
            تقليص إلى <bdi dir="ltr">{conflict.shortenedMinutes}</bdi> د
          </GlassButton>
        )}
        <button
          type="button"
          onClick={onStartAfter}
          className="dr-press glass-btn min-h-[44px] flex-1 rounded-xl px-3 py-2 text-[13px] font-medium cursor-pointer"
        >
          البدء بعد <TimeText value={resumeLabel} />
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
  <div className="mb-3 flex items-center justify-between gap-2 rounded-2xl border border-hairline bg-well px-3 py-2 dr-phone-meta text-xs">
    <div className="min-w-0">
      <TruncatedTitle className="font-semibold text-ink">{session.title}</TruncatedTitle>
      <div className="font-mono-tabular dr-phone-meta text-[11px] text-[var(--text-muted)]">
        المنقضي <bdi dir="ltr">{elapsedMinutes} / {session.plannedMinutes}</bdi> د · {session.phase === 'running' ? 'قيد التشغيل' : 'متوقف مؤقتاً'}
      </div>
    </div>
    <div className="flex shrink-0 items-center gap-1.5">
      <button
        type="button"
        onClick={onExtend5}
        className="dr-press flex min-h-[44px] items-center gap-1 rounded-xl glass-btn px-2.5 text-[13px] font-semibold cursor-pointer"
        aria-label="إضافة 5 دقائق"
      >
        <Plus className="h-3.5 w-3.5" />
        <bdi dir="ltr">+5</bdi>
      </button>
      <GlassButton
        variant="primary"
        onClick={onComplete}
      >
        إنهاء
      </GlassButton>
    </div>
  </div>
);

interface FocusOutcomeStripProps {
  session: FocusSession;
  onSelectOutcome: (outcome: FocusOutcome) => void;
}

export const FocusOutcomeStrip: React.FC<FocusOutcomeStripProps> = ({ session, onSelectOutcome }) => (
  <div className="mb-3 rounded-2xl border border-hairline bg-well p-3 dr-phone-meta text-xs">
    <div className="flex items-center justify-between gap-2">
      <TruncatedTitle className="font-semibold text-ink">{session.title}</TruncatedTitle>
      <span className="font-mono-tabular shrink-0 dr-phone-meta text-[11px] text-[var(--dr-aqua)]">
        الفعلي: <bdi dir="ltr">{session.elapsedMinutes}</bdi> د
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
            className={`dr-press min-h-[44px] rounded-xl border px-2 text-[13px] cursor-pointer ${
              active ? CHOICE_ON : CHOICE_OFF
            }`}
          >
            {opt.labelAr}
          </button>
        );
      })}
    </div>
  </div>
);
