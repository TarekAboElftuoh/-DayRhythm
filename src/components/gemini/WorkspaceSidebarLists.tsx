import React from 'react';
import { Calendar, Check, SquareCheckBig, Circle, ExternalLink } from 'lucide-react';
import type { AppLanguage, GeoLocation, GoogleCalendarEventItem, DayTask, LifeProfile } from '../../types/dayrhythm';
import { DEFAULT_TZ, formatIsoTo12h } from '../../engines/prayerEngine';
import { cleanCalendarText } from '../../services/apiClient';
import { resolveDisplayEventDescription } from '../../utils/eventDefaultDescription';
import { EmptyState } from '../ui/EmptyState';
import { TimeRange, TimeText } from '../ui/TimeText';

export const WorkspaceSidebarLists: React.FC<{
  sidebarTab: 'events' | 'tasks' | 'memories';
  calendarEvents: GoogleCalendarEventItem[];
  dayTasks: DayTask[];
  language: AppLanguage;
  activeLocation: GeoLocation;
  lifeProfile: LifeProfile;
}> = ({ sidebarTab, calendarEvents, dayTasks, language, activeLocation, lifeProfile }) => {
  if (sidebarTab === 'events') {
    if (calendarEvents.length === 0) {
      return <EmptyState icon={Calendar} title="لا توجد أحداث في الأيام السبعة القادمة" />;
    }
    return (
      <ul className="divide-y divide-hairline max-h-[420px] overflow-y-auto ps-1">
        {calendarEvents.map((ev) => {
          const descClean = cleanCalendarText(ev.description);
          const tz = activeLocation.timeZone || lifeProfile.currentTimeZone || DEFAULT_TZ;
          return (
            <li key={`${ev.calendarId ?? 'primary'}-${ev.id}`} className="py-2.5 first:pt-0 text-xs space-y-1">
              <div className="flex items-start justify-between gap-2">
                <span className="font-semibold text-ink leading-snug"><bdi>{ev.summary}</bdi></span>
                {ev.htmlLink && (
                  <a
                    href={ev.htmlLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 sm:p-1 items-center justify-center rounded-xl text-[var(--dr-aqua)] hover:text-ink hover:bg-ink/10 sun:hover:bg-[var(--sun-hover)] shrink-0 transition-colors"
                    title="فتح في Google Calendar"
                    aria-label="فتح في Google Calendar"
                  >
                    <ExternalLink strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" />
                  </a>
                )}
              </div>
              <p className="text-xs text-[var(--text-muted)] line-clamp-2">{resolveDisplayEventDescription(ev.summary, descClean)}</p>
              <div className="font-mono-tabular text-xs text-[var(--dr-aqua)] whitespace-nowrap">
                {ev.end && !ev.isAllDay
                  ? <TimeRange from={formatIsoTo12h(ev.start, language, { timeZone: tz })} to={formatIsoTo12h(ev.end, language, { includeDate: false, timeZone: tz })} />
                  : <TimeText value={formatIsoTo12h(ev.start, language, { timeZone: tz })} />}
              </div>
            </li>
          );
        })}
      </ul>
    );
  }

  if (dayTasks.length === 0) {
    return <EmptyState icon={SquareCheckBig} title="لا توجد مهام حالياً" />;
  }

  return (
    <ul className="divide-y divide-hairline max-h-[420px] overflow-y-auto ps-1">
      {dayTasks.map((t) => {
        const date = t.scheduledDate ?? t.dueDate;
        return (
          <li key={t.id} className={`py-2.5 first:pt-0 text-xs ${t.completed ? 'opacity-50' : ''}`}>
            <div className="flex items-start gap-1.5 font-medium text-ink">
              {t.completed ? (
                <Check strokeWidth={1.75} className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[var(--dr-success)]" aria-hidden="true" />
              ) : (
                <Circle strokeWidth={1.75} className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
              )}
              <span><bdi>{t.title}</bdi></span>
            </div>
            <div className="text-xs text-[var(--text-muted)] mt-1 flex items-center justify-between gap-2">
              <span className="truncate"><bdi>{t.listId}</bdi></span>
              {date && <bdi dir="ltr" className="font-mono-tabular text-[var(--dr-aqua)] shrink-0">{date}</bdi>}
            </div>
          </li>
        );
      })}
    </ul>
  );
};
