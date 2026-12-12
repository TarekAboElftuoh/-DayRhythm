import React from 'react';
import { ExternalLink } from 'lucide-react';
import type { AppLanguage, GeoLocation, GoogleCalendarEventItem, DayTask, LifeProfile } from '../../types/dayrhythm';
import { formatIsoTo12h } from '../../engines/prayerEngine';
import { cleanCalendarText } from '../../services/apiClient';
import { resolveDisplayEventDescription } from '../../utils/eventDefaultDescription';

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
      return <p className="text-xs text-[var(--text-muted)] py-6 text-center">لا توجد أحداث مسجلة في الأيام السبعة القادمة.</p>;
    }
    return (
      <ul className="divide-y divide-white/10 [html.theme-sun_&]:divide-[var(--sun-hairline)] max-h-[420px] overflow-y-auto ps-1">
        {calendarEvents.map((ev) => {
          const descClean = cleanCalendarText(ev.description);
          const tz = activeLocation.timeZone || lifeProfile.currentTimeZone || 'Africa/Cairo';
          return (
            <li key={`${ev.calendarId ?? 'primary'}-${ev.id}`} className="py-2.5 first:pt-0 text-xs space-y-1">
              <div className="flex items-start justify-between gap-2">
                <span className="font-semibold text-[var(--text-primary)] leading-snug">{ev.summary}</span>
                {ev.htmlLink && (
                  <a href={ev.htmlLink} target="_blank" rel="noopener noreferrer" className="text-[var(--dr-aqua)] hover:text-[var(--text-primary)] shrink-0 transition-colors" title="فتح في Google Calendar">
                    <ExternalLink strokeWidth={1.75} className="w-4 h-4" />
                  </a>
                )}
              </div>
              <p className="text-xs text-[var(--text-muted)] line-clamp-2">{resolveDisplayEventDescription(ev.summary, descClean)}</p>
              <div className="font-mono-tabular text-xs text-[var(--dr-aqua)] whitespace-nowrap">
                {formatIsoTo12h(ev.start, language, { timeZone: tz })}
                {ev.end && !ev.isAllDay ? ` – ${formatIsoTo12h(ev.end, language, { includeDate: false, timeZone: tz })}` : ''}
              </div>
            </li>
          );
        })}
      </ul>
    );
  }

  if (dayTasks.length === 0) {
    return <p className="text-xs text-[var(--text-muted)] py-6 text-center">لا توجد مهام حالياً</p>;
  }

  return (
    <ul className="divide-y divide-white/10 [html.theme-sun_&]:divide-[var(--sun-hairline)] max-h-[420px] overflow-y-auto ps-1">
      {dayTasks.map((t) => {
        const date = t.scheduledDate ?? t.dueDate;
        return (
          <li key={t.id} className={`py-2.5 first:pt-0 text-xs ${t.completed ? 'opacity-50' : ''}`}>
            <div className="font-medium text-[var(--text-primary)]">{t.completed ? '✓ ' : '○ '}{t.title}</div>
            <div className="text-xs text-[var(--text-muted)] mt-1 flex items-center justify-between gap-2">
              <span className="truncate">{t.listId}</span>
              {date && <span className="font-mono-tabular text-[var(--dr-aqua)] shrink-0">{date}</span>}
            </div>
          </li>
        );
      })}
    </ul>
  );
};
