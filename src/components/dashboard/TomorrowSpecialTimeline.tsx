import React from 'react';
import { CalendarDays, Trash2, ExternalLink } from 'lucide-react';
import { EmptyState } from '../ui/EmptyState';
import { formatIsoTo12h } from '../../engines/prayerEngine';
import { resolveDisplayEventDescription } from '../../utils/eventDefaultDescription';
import type { DashboardController } from './useDashboardController';

/** المميز tab: non-routine events of the next 7 days. غدًا renders TomorrowTimeline. */
export const TomorrowSpecialTimeline: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    language, calendarConnected, calendarUserEmail, activeTimeZone, todayCairoIso, setConfirmDeleteGoogleEv, tomorrowCairoIso, nonRoutineUpcomingEvents, getEventCairoDateIso, formatCairoDayHeading, resolveCalendarEventText,
  } = d;
  if (!calendarConnected || nonRoutineUpcomingEvents.length === 0) {
    return (
      <EmptyState
        icon={CalendarDays}
        title={calendarConnected ? 'لا مواعيد مميزة خلال 7 أيام' : 'اربط التقويم لعرض المواعيد المميزة'}
      />
    );
  }

  return (
    <div className="mt-4 divide-y divide-[var(--border-subtle)] sun:divide-hairline">
      {nonRoutineUpcomingEvents.map((event) => {
        const { title, detail } = resolveCalendarEventText(event);
        const date = getEventCairoDateIso(event.start);
        const dayLabel = date === todayCairoIso ? 'اليوم'
          : date === tomorrowCairoIso ? 'غدًا' : formatCairoDayHeading(date);
        return (
          <div key={`sp-${event.calendarId ?? 'primary'}-${event.id}`} className="flex items-start justify-between gap-3 py-3 text-xs">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: event.calendarColor || 'var(--dr-aqua)' }}
                  aria-hidden="true"
                />
                <span className="break-words font-semibold text-ink">{title}</span>
                <span className="text-[var(--text-muted)]">· {dayLabel}</span>
                {event.calendarTitle && event.calendarTitle !== calendarUserEmail && (
                  <span className="text-[var(--text-muted)]">· <bdi>{event.calendarTitle}</bdi></span>
                )}
              </div>
              <div className="mt-1 line-clamp-2 leading-relaxed text-[var(--text-muted)]">
                {resolveDisplayEventDescription(title, detail)}
              </div>
              <div className="mt-1 font-mono-tabular text-[var(--dr-aqua)]">
                {event.isAllDay ? 'طوال اليوم' : (
                  <>
                    <bdi dir="ltr">{formatIsoTo12h(event.start, language, { timeZone: activeTimeZone })}</bdi>
                    {event.end && <> – <bdi dir="ltr">{formatIsoTo12h(event.end, language, { includeDate: false, timeZone: activeTimeZone })}</bdi></>}
                  </>
                )}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {event.htmlLink && (
                <a
                  href={event.htmlLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex size-11 items-center justify-center rounded-xl text-[var(--dr-success)] hover:bg-[var(--bg-locked)]"
                  aria-label="فتح في التقويم"
                  title="فتح في التقويم"
                >
                  <ExternalLink strokeWidth={1.75} className="size-4" aria-hidden="true" />
                </a>
              )}
              <button
                type="button"
                onClick={() => setConfirmDeleteGoogleEv(event)}
                className="dr-press flex size-11 cursor-pointer items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-rose-500/10 hover:text-[var(--status-danger)]"
                aria-label="حذف الموعد"
                title="حذف الموعد"
              >
                <Trash2 strokeWidth={1.75} className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
};
