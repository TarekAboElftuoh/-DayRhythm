import React, { useState } from 'react';
import { TriangleAlert, MessageSquare } from 'lucide-react';
import type { AppLanguage } from '../../types/dayrhythm';
import { formatTime24To12h } from '../../engines/prayerEngine';
import { FormSection } from '../medications/form/FormSection';
import { GlassButton } from '../ui/GlassButton';
import { TimeText } from '../ui/TimeText';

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
 * Smoothly animated aria-live status slot: free slot / conflict (tap to expand) + suggested-time pill (+ optional Gemini assist).
 * Stays blank while scrubbing so the sheet height eases smoothly without abrupt jumps.
 */
export const EventConflictBadge: React.FC<EventConflictBadgeProps> = ({
  conflict,
  language,
  scrubbing = false,
  onApplySuggested,
  onAskGemini,
}) => {
  const warningText = conflict.warnings.length > 0 ? conflict.warnings.join(' · ') : 'تعارض في الوقت';
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const expanded = conflict.hasConflict && expandedKey === warningText;
  const view = scrubbing ? 'scrubbing' : conflict.hasConflict ? 'conflict' : 'free';
  const sizeKey = `${expanded ? 1 : 0}:${warningText}:${conflict.suggestedTime24 ?? ''}:${onAskGemini ? 1 : 0}`;

  return (
    <div aria-live="polite">
      <FormSection view={view} size={sizeKey}>
        {scrubbing ? (
          <div className="min-h-11" />
        ) : conflict.hasConflict ? (
          <div className="flex min-h-11 flex-wrap items-center gap-2">
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpandedKey(expanded ? null : warningText)}
              className="dr-press dr-press--flat flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg text-start dr-phone-meta text-xs text-[var(--dr-warning-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dr-aqua)]"
            >
              <TriangleAlert strokeWidth={1.5} className="h-4 w-4 shrink-0 text-[var(--dr-warning)]" aria-hidden="true" />
              <span className={expanded ? 'leading-5' : 'line-clamp-2 leading-5'}>
                {warningText}
              </span>
            </button>
            {conflict.suggestedTime24 && onApplySuggested && (
              <GlassButton variant="pill" size="sm" onClick={onApplySuggested} className="min-h-11 shrink-0">
                <span>
                  الوقت المقترح <TimeText value={formatTime24To12h(conflict.suggestedTime24, language)} />
                </span>
              </GlassButton>
            )}
            {onAskGemini && (
              <GlassButton size="sm" onClick={onAskGemini} className="min-h-11 shrink-0">
                <MessageSquare strokeWidth={1.5} className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  اسأل <bdi dir="ltr">Gemini</bdi>
                </span>
              </GlassButton>
            )}
          </div>
        ) : (
          <div className="flex min-h-11 items-center gap-2 dr-phone-meta text-xs text-[var(--dr-aqua)]">
            <span>الوقت متاح</span>
          </div>
        )}
      </FormSection>
    </div>
  );
};
