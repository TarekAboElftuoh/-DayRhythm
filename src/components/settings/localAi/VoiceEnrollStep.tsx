import React from 'react';
import { ENROLL_PHRASES } from '../../../ai/onboarding/enrollmentScript';
import { useEnrollment, type EnrollmentState } from '../../../ai/onboarding/useEnrollment';
import { GlassButton } from '../../ui/GlassButton';
import { HOST_COPY } from './packCopy';

export interface VoiceEnrollViewProps extends EnrollmentState {
  available: boolean;
  onRecord: () => void;
  onNext: () => void;
}

export const VoiceEnrollView: React.FC<VoiceEnrollViewProps> = ({ available, phase, sampleIdx, error, onRecord, onNext }) => {
  if (!available) {
    return (
      <div className="space-y-3">
        <p className="text-xs text-[var(--text-muted)]">
          التحكم في المنبه بصوتك لسه <span className="font-semibold text-ink">{HOST_COPY.comingSoon}</span>.
          تقدر تظبط أسلوبك واختصاراتك دلوقتي.
        </p>
        <GlassButton variant="primary" onClick={onNext} className="w-full">التالي</GlassButton>
      </div>
    );
  }
  const phrase = ENROLL_PHRASES[sampleIdx];
  return (
    <div className="space-y-3">
      <p className="text-xs text-[var(--text-muted)]">
        بصمة صوتك بتتحفظ مشفّرة على الجهاز ده بس. الصوت نفسه مش بيتسجل ولا بيترفع.
      </p>
      {phrase ? (
        <div className="min-h-[96px] rounded-xl border border-hairline bg-[var(--bg-surface)] p-3 space-y-1">
          <p className="text-[11px] text-[var(--text-muted)]">
            الجملة <bdi dir="ltr">{sampleIdx + 1}/{ENROLL_PHRASES.length}</bdi>
            {phrase.far && <> · قولها من على بُعد <bdi dir="ltr">1.5</bdi> متر</>}
          </p>
          <p className="text-sm font-semibold text-ink">{phrase.text}</p>
        </div>
      ) : (
        <p className="min-h-[96px] text-sm font-semibold text-ink">بصمة صوتك اتسجلت.</p>
      )}
      <p className="min-h-[20px] text-xs text-amber-400" role="status">{error}</p>
      {phase !== 'done' && (
        <GlassButton variant="primary" onClick={onRecord} disabled={phase === 'recording'} className="w-full">
          {phase === 'recording' ? 'سامعك...' : error ? 'سجّل تاني' : 'سجّل'}
        </GlassButton>
      )}
      <GlassButton variant={phase === 'done' ? 'primary' : 'ghost'} onClick={onNext} className="w-full">
        {phase === 'done' ? 'التالي' : 'تخطّي'}
      </GlassButton>
    </div>
  );
};

/** Step 1. Nothing is sent to the native app unless voice control is available and the user taps record. */
export const VoiceEnrollStep: React.FC<{ available: boolean; onNext: (enrolled: boolean) => void }> = ({ available, onNext }) => {
  const { phase, sampleIdx, error, record, cancel } = useEnrollment();
  return (
    <VoiceEnrollView
      available={available}
      phase={phase}
      sampleIdx={sampleIdx}
      error={error}
      onRecord={record}
      onNext={() => { cancel(); onNext(phase === 'done'); }}
    />
  );
};
