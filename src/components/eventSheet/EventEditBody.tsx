import React, { useState } from 'react';
import type { AppLanguage } from '../../types/dayrhythm';
import type { DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import { resolveDisplayEventDescription } from '../../utils/eventDefaultDescription';
import { AllowOverlapRow } from '../tasks/AllowOverlapRow';
import { EventDeleteRow } from '../timeline/EventDeleteRow';
import type { Span } from '../timeline/TimeScrubber';
import { RippleShiftRow } from '../timeline/RippleShiftRow';
import type { RippleShiftPreset } from '../timeline/timelineRipple';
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
  ripplePresets: RippleShiftPreset[];
  isSaving: boolean;
  onStartChange: (next: number) => void;
  onDurationChange: (next: number) => void;
  onApplySuggested: () => void;
  onRippleShiftFollowing?: (preset: RippleShiftPreset) => Promise<void> | void;
  onDeleteEvent?: (item: DayTimelinePlacedItem) => void;
  onClose: () => void;
}

/**
 * Three-tier body for editing a calendar event:
 * Tier 1 (title, time strip, conflict badge) -> Tier 2 (allowOverlap + collapsible description)
 * -> quiet end section (defer what follows + delete).
 */
export const EventEditBody: React.FC<EventEditBodyProps> = ({
  item, language, title, onTitleChange, description, onDescriptionChange, seedTitle, fullDescriptionText,
  editable, allowOverlap, onAllowOverlapChange, startMin, durationMin, point = false, busySpans, lockedSpans,
  conflict, ripplePresets, isSaving, onStartChange, onDurationChange, onApplySuggested, onRippleShiftFollowing,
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
            <RippleShiftRow presets={ripplePresets} disabled={isSaving} onShift={(preset) => void onRippleShiftFollowing(preset)} />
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
