import React, { useState } from 'react';
import { FastForward } from 'lucide-react';
import type { AppLanguage } from '../../types/dayrhythm';
import type { DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import { haptic } from '../../services/hapticBridge';
import { resolveDisplayEventDescription } from '../../utils/eventDefaultDescription';
import { AllowOverlapRow } from '../tasks/AllowOverlapRow';
import { EventDeleteRow } from '../timeline/EventDeleteRow';
import type { Span } from '../timeline/TimeScrubber';
import type { RippleShiftChange } from '../timeline/timelineRipple';
import { GlassButton } from '../ui/GlassButton';
import { EventConflictBadge, type EventConflictInfo } from './EventConflictBadge';
import { EventDescriptionRow } from './EventDescriptionRow';
import { EventTimeStrip } from './EventTimeStrip';
import { EventTitleField } from './EventTitleField';

export interface EventEditBodyProps {
  item: DayTimelinePlacedItem;
  language: AppLanguage;
  title: string;
  onTitleChange: (next: string) => void;
  description: string;
  onDescriptionChange: (next: string) => void;
  seedTitle: string;
  fullDescriptionText: string;
  editable: boolean;
  allowOverlap: boolean;
  onAllowOverlapChange: (next: boolean) => void;
  startMin: number;
  durationMin: number;
  point?: boolean;
  busySpans: Span[];
  lockedSpans: Span[];
  conflict: EventConflictInfo;
  rippleChanges: RippleShiftChange[];
  isSaving: boolean;
  onStartChange: (next: number) => void;
  onDurationChange: (next: number) => void;
  onApplySuggested: () => void;
  onRippleShiftFollowing?: (item: DayTimelinePlacedItem, changes: RippleShiftChange[]) => Promise<void> | void;
  onDeleteEvent?: (item: DayTimelinePlacedItem) => void;
  onClose: () => void;
}

/**
 * Three-tier body for editing a calendar event:
 * Tier 1 (title, time strip, conflict badge) -> Tier 2 (allowOverlap + collapsible description)
 * -> quiet end section (ripple +15m + delete).
 */
export const EventEditBody: React.FC<EventEditBodyProps> = ({
  item, language, title, onTitleChange, description, onDescriptionChange, seedTitle, fullDescriptionText,
  editable, allowOverlap, onAllowOverlapChange, startMin, durationMin, point = false, busySpans, lockedSpans,
  conflict, rippleChanges, isSaving, onStartChange, onDurationChange, onApplySuggested, onRippleShiftFollowing,
  onDeleteEvent, onClose,
}) => {
  const [scrubbing, setScrubbing] = useState(false);
  const allDay = item.scheduleBlock?.isAllDay;
  const showRipple = Boolean(onRippleShiftFollowing && !point && !allDay);
  const showDelete = Boolean(onDeleteEvent && (item.googleEventId || item.scheduleBlockId));
  const readOnlyFallback = !editable ? resolveDisplayEventDescription(seedTitle, fullDescriptionText) : undefined;

  return (
    <div className="space-y-3">
      {/* Tier 1: title, time strip, conflict badge */}
      <div className="space-y-3">
        <EventTitleField value={title} onChange={onTitleChange} emoji={item.emoji} readOnly={!editable} />
        {allDay ? <p className="dr-phone-meta text-xs text-[var(--text-muted)]">طوال اليوم</p> : (
          <>
            <EventTimeStrip
              startMin={startMin}
              durationMin={durationMin}
              language={language}
              conflict={conflict.hasConflict}
              busy={busySpans}
              locked={lockedSpans}
              minDuration={point ? 0 : 5}
              hideDuration={point}
              onStartChange={onStartChange}
              onDurationChange={onDurationChange}
              onScrubbing={setScrubbing}
            />
            <EventConflictBadge
              conflict={conflict}
              language={language}
              scrubbing={scrubbing}
              onApplySuggested={onApplySuggested}
            />
          </>
        )}
      </div>

      {/* Tier 2: immediate overlap toggle (always visible without pencil) + collapsible description */}
      <div className="space-y-2">
        {!allDay && <AllowOverlapRow checked={allowOverlap} onChange={onAllowOverlapChange} label="السماح بالتداخل" />}
        <EventDescriptionRow
          value={description}
          onChange={onDescriptionChange}
          title={title || seedTitle}
          readOnly={!editable}
          readOnlyFallback={readOnlyFallback}
        />
      </div>

      {/* Quiet end section: ripple shift + delete */}
      {(showRipple || showDelete) && (
        <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
          {showRipple && onRippleShiftFollowing && (
            <GlassButton
              size="sm"
              disabled={isSaving || rippleChanges.length === 0}
              onClick={() => {
                haptic('click');
                void onRippleShiftFollowing(item, rippleChanges);
              }}
              className="w-full min-h-11 font-semibold"
            >
              <FastForward strokeWidth={1.5} className="h-4 w-4 shrink-0 text-[var(--dr-aqua)]" aria-hidden="true" />
              <span>
                تأجيل الأحداث التالية <bdi dir="ltr">+15</bdi> د
              </span>
              {rippleChanges.length > 0 && (
                <bdi dir="ltr" className="rounded-full bg-[var(--dr-aqua)]/15 px-2 py-1 font-mono-tabular dr-phone-meta text-xs text-[var(--dr-aqua)]">
                  {rippleChanges.length}
                </bdi>
              )}
            </GlassButton>
          )}
          {showDelete && onDeleteEvent && (
            <EventDeleteRow
              key={item.id}
              isGoogle={Boolean(item.googleEventId)}
              disabled={isSaving}
              onDelete={() => {
                onClose();
                onDeleteEvent(item);
              }}
            />
          )}
        </div>
      )}
    </div>
  );
};
