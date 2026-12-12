import React from 'react';
import { AlertTriangle, CheckCircle2, MessageSquare, Sparkles } from 'lucide-react';
import type { AppLanguage } from '../../types/dayrhythm';
import { formatTime24To12h } from '../../engines/prayerEngine';
import { GlassButton } from '../ui/GlassButton';

export interface EventConflictInfo {
  hasConflict: boolean;
  warnings: string[];
  suggestedTime24: string | null;
}

export interface EventConflictBadgeProps {
  conflict: EventConflictInfo;
  language: AppLanguage;
  scrubbing?: boolean;
  onApplySuggested?: () => void;
  onAskGemini?: () => void;
}

/**
 * Fixed min-h-11 aria-live status slot: free slot / conflict + suggested-time pill (+ optional Gemini assist).
 * Stays blank while scrubbing so the sheet height never jumps during drag.
 */
export const EventConflictBadge: React.FC<EventConflictBadgeProps> = ({
  conflict,
  language,
  scrubbing = false,
  onApplySuggested,
  onAskGemini,
}) => {
  if (scrubbing) {
    return <div className="min-h-11" aria-live="polite" />;
  }

  return (
    <div className="flex min-h-11 flex-wrap items-center gap-2" aria-live="polite">
      {conflict.hasConflict ? (
        <>
          <div className="flex min-w-0 flex-1 items-center gap-2 text-xs text-amber-200 [html.theme-sun_&]:text-amber-800">
            <AlertTriangle strokeWidth={1.5} className="h-4 w-4 shrink-0 text-amber-300 [html.theme-sun_&]:text-amber-800" aria-hidden="true" />
            <span className="truncate" title={conflict.warnings.join(' · ')}>
              {conflict.warnings[0] ?? 'تعارض في الوقت'}
            </span>
          </div>
          {conflict.suggestedTime24 && onApplySuggested && (
            <GlassButton variant="pill" size="sm" onClick={onApplySuggested} className="min-h-11 shrink-0">
              <Sparkles strokeWidth={1.5} className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                تطبيق المقترح (<bdi>{formatTime24To12h(conflict.suggestedTime24, language)}</bdi>)
              </span>
            </GlassButton>
          )}
          {onAskGemini && (
            <GlassButton size="sm" onClick={onAskGemini} className="min-h-11 shrink-0">
              <MessageSquare strokeWidth={1.5} className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                رتّبه بـ <bdi dir="ltr">Gemini</bdi>
              </span>
            </GlassButton>
          )}
        </>
      ) : (
        <div className="flex items-center gap-2 text-xs text-[var(--dr-aqua)]">
          <CheckCircle2 strokeWidth={1.5} className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>الوقت فاضي</span>
        </div>
      )}
    </div>
  );
};
