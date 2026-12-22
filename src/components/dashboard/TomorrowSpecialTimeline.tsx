import React from 'react';
import { Pencil, Trash2, ExternalLink } from 'lucide-react';
import { m, useReducedMotion } from 'framer-motion';
import type { GoogleCalendarEventItem } from '../../types/dayrhythm';
import { calendarEventsToBlocks } from '../../engines/rhythm/calendarEventBlocks';
import { applyLocalMoves } from '../../engines/rhythm/localMoves';
import { buildTomorrowTimeline } from '../../engines/rhythm/tomorrowTimeline';
import { resolveProfileLocationOn } from '../../engines/rhythm/occupiedSchedule';
import { classifyScientificTaskEnergy, type DayTimelinePlacedItem } from '../../engines/rhythm/timelineTypes';
import { loadSpecialFastDecisions } from '../../utils/specialFastDecisions';
import { BlockEditorSheet } from '../timeline/BlockEditorSheet';
import { useTimelineMoves } from './useTimelineMoves';
import { formatIsoTo12h, formatMinutes24h } from '../../engines/prayerEngine';
import { resolveDisplayEventDescription } from '../../utils/eventDefaultDescription';
import type { DashboardController } from './useDashboardController';
import { TimeRange, TimeText } from '../ui/TimeText';

/** المميز tab: non-routine events of the next 7 days. غدًا renders TomorrowTimeline. */
export const TomorrowSpecialTimeline: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    language, calendarConnected, calendarUserEmail, activeTimeZone, todayCairoIso, setConfirmDeleteGoogleEv, tomorrowCairoIso, nonRoutineUpcomingEvents, getEventCairoDateIso, formatCairoDayHeading, resolveCalendarEventText,
  } = d;
  const reduced = useReducedMotion();
  const [editing, setEditing] = React.useState<{
    event: GoogleCalendarEventItem; item: DayTimelinePlacedItem; date: string;
  } | null>(null);
  const date = editing?.date ?? todayCairoIso;
  const moves = useTimelineMoves({ ...d.moveDeps, targetDate: date });
  const future = React.useMemo(() => date === todayCairoIso ? null : buildTomorrowTimeline({
    ...d.futureScheduleInput, tomorrowIso: date,
    location: resolveProfileLocationOn(d.travelState, d.lifeProfile, date),
    specialFastDecisions: loadSpecialFastDecisions(),
  }), [date, todayCairoIso, d.futureScheduleInput, d.travelState, d.lifeProfile]);

  const edit = (event: GoogleCalendarEventItem, eventDate: string) => {
    const [original] = calendarEventsToBlocks([event], eventDate, activeTimeZone);
    if (!original) {
      d.showToast?.('تعذر فتح هذا الموعد للتعديل', 'warning');
      return;
    }
    // All-day and unplaced events also need a draft even when absent from the grid.
    const { starts, durations } = d.futureScheduleInput.localMoves;
    const [block] = applyLocalMoves([original], eventDate, { starts, durations, unplaced: {} }, 0);
    const { id, startMin, durationMin, googleCalendarId } = block;
    const item: DayTimelinePlacedItem = {
      id: `placed_blk_${id}`, sourceId: id, kind: 'event', title: event.summary,
      emoji: block.emojiPair, energyCategory: classifyScientificTaskEnergy(event.summary),
      startMin, durationMin, endMin: startMin + durationMin, completed: block.completed,
      googleEventId: event.id, googleCalendarId, scheduleBlockId: id, scheduleBlock: block,
    };
    setEditing({ event, item, date: eventDate });
  };

  return (
    <m.div initial={reduced ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }}
      className="mt-4 divide-y divide-[var(--border-subtle)] sun:divide-hairline">
      {nonRoutineUpcomingEvents.map((event) => {
        const { title, detail } = resolveCalendarEventText(event);
        const date = getEventCairoDateIso(event.start);
        const dayLabel = date === todayCairoIso ? 'اليوم'
          : date === tomorrowCairoIso ? 'غدًا' : formatCairoDayHeading(date);
        return (
          <div key={`sp-${event.calendarId ?? 'primary'}-${event.id}`} className="flex items-start justify-between gap-2 py-3 text-xs">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: event.calendarColor || 'var(--dr-aqua)' }}
                  aria-hidden="true"
                />
                <bdi className="min-w-0 [overflow-wrap:anywhere] font-semibold text-ink">{title}</bdi>
                <span className="text-[var(--text-muted)]">· <bdi>{dayLabel}</bdi></span>
                {event.calendarTitle && event.calendarTitle !== calendarUserEmail && (
                  <span className="text-[var(--text-muted)]">· <bdi className="[overflow-wrap:anywhere]">{event.calendarTitle}</bdi></span>
                )}
              </div>
              <div className="mt-1 line-clamp-2 leading-relaxed text-[var(--text-muted)]">
                {resolveDisplayEventDescription(title, detail)}
              </div>
              <div className="mt-1 font-mono-tabular text-[var(--dr-aqua)]">
                {event.isAllDay ? 'طوال اليوم' : (
                  <>
                    {event.end
                      ? <TimeRange from={formatIsoTo12h(event.start, language, { timeZone: activeTimeZone })} to={formatIsoTo12h(event.end, language, { includeDate: false, timeZone: activeTimeZone })} />
                      : <TimeText value={formatIsoTo12h(event.start, language, { timeZone: activeTimeZone })} />}
                  </>
                )}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => edit(event, date)}
                className="dr-press flex size-[44px] cursor-pointer items-center justify-center rounded-xl text-[var(--dr-aqua)] hover:bg-[var(--bg-locked)]"
                aria-label={`تعديل الموعد ${title}`}
                title="تعديل الموعد"
              >
                <Pencil strokeWidth={1.75} className="size-4" aria-hidden="true" />
              </button>
              {event.htmlLink && (
                <a
                  href={event.htmlLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex size-[44px] items-center justify-center rounded-xl text-[var(--dr-success)] hover:bg-[var(--bg-locked)]"
                  aria-label="فتح في التقويم"
                  title="فتح في التقويم"
                >
                  <ExternalLink strokeWidth={1.75} className="size-4" aria-hidden="true" />
                </a>
              )}
              <button
                type="button"
                onClick={() => setConfirmDeleteGoogleEv(event)}
                className="dr-press flex size-[44px] cursor-pointer items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-rose-500/10 hover:text-[var(--status-danger)]"
                aria-label="حذف الموعد"
                title="حذف الموعد"
              >
                <Trash2 strokeWidth={1.75} className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        );
      })}
      <BlockEditorSheet
        item={editing?.item ?? null} model={future?.model ?? d.dayTimelineModel}
        prayers={future?.prayers ?? d.prayers} plan={future?.plan ?? d.dailyRhythmPlan}
        profile={d.lifeProfile} todayIso={date} language={language} futureDay={!!future}
        calendarConnected={calendarConnected} isSaving={d.isSyncingAutoPlace}
        onClose={() => setEditing(null)}
        onDeleteEvent={() => editing && setConfirmDeleteGoogleEv(editing.event)}
        onUpdateEventDetails={moves.handleUpdateEventDetails}
        onSave={async (item, next) => {
          await moves.handleCommitTimelineItemMove(
            { ...item, kind: 'event', durationMin: next.durationMin },
            { startMin: next.startMin, time24: formatMinutes24h(next.startMin) },
          );
          setEditing(null);
        }}
      />
    </m.div>
  );
};
