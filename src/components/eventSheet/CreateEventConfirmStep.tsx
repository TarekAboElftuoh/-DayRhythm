import React from 'react';
import type { AppLanguage } from '../../types/dayrhythm';
import { formatTime24To12h } from '../../engines/prayerEngine';
import { GlassButton } from '../ui/GlassButton';
import { TimeText } from '../ui/TimeText';

export interface CreateEventConfirmStepProps {
  title: string;
  dateIso: string;
  startTime24: string;
  durationMinutes: number;
  description?: string;
  language: AppLanguage;
  busy: boolean;
  onConfirm: () => void;
  onBack: () => void;
}

/** Conflict-override review step before creating a Google Calendar event. */
export const CreateEventConfirmStep: React.FC<CreateEventConfirmStepProps> = ({
  title,
  dateIso,
  startTime24,
  durationMinutes,
  description,
  language,
  busy,
  onConfirm,
  onBack,
}) => {
  const trimmedDescription = description?.trim();
  const durationLabel = durationMinutes === 0 ? 'بدون مدة' : `${durationMinutes} دقيقة`;

  return (
    <div className="space-y-4 dr-phone-meta text-xs">
      <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-elevated)] p-4">
        <div className="dr-phone-body text-sm font-semibold text-ink">
          <bdi>{title}</bdi>
        </div>
        <div className="font-mono-tabular text-[var(--dr-aqua)]">
          <bdi dir="ltr">{dateIso}</bdi> · <TimeText value={formatTime24To12h(startTime24, language)} />{' '}
          ({durationLabel})
        </div>
        {trimmedDescription && (
          <p className="whitespace-pre-wrap line-clamp-3 dr-phone-meta text-xs leading-relaxed text-[var(--text-muted)] [overflow-wrap:anywhere]">
            {trimmedDescription}
          </p>
        )}
      </div>
      <div className="flex items-center gap-2">
        <GlassButton variant="primary" disabled={busy} onClick={onConfirm} className="flex-1 min-h-11">
          {busy ? 'جارٍ الإضافة...' : 'تأكيد الإضافة'}
        </GlassButton>
        <GlassButton disabled={busy} onClick={onBack} className="min-h-11 px-4">
          تعديل
        </GlassButton>
      </div>
    </div>
  );
};
