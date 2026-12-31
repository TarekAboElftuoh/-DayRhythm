import React, { useMemo } from 'react';
import { Calendar, Circle, RefreshCw } from 'lucide-react';
import type {
  AppLanguage,
  DayTask,
  GeoLocation,
  GoogleCalendarEventItem,
  LifeProfile,
} from '../../types/dayrhythm';
import { DEFAULT_TZ, formatIsoTo12h, getDateIsoInTimeZone } from '../../engines/prayerEngine';
import { zonedMinuteToEpochMs } from '../../engines/rhythm/zonedAlarmTime';
import { TruncatedTitle } from '../ui/TruncatedTitle';
import { GlassButton } from '../ui/GlassButton';
import { TimeRange, TimeText } from '../ui/TimeText';

type GlanceItem =
  | { kind: 'event'; id: string; title: string; start: string; end?: string; isAllDay?: boolean; sortMs: number }
  | { kind: 'task'; id: string; title: string; date?: string; sortMs: number };

const MAX_GLANCE_ITEMS = 3;

function toSortMs(iso?: string, tz: string = DEFAULT_TZ): number {
  if (!iso) return Number.MAX_SAFE_INTEGER;
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return zonedMinuteToEpochMs(iso, 0, tz);
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? Number.MAX_SAFE_INTEGER : parsed;
}

export const TodayGlance: React.FC<{
  calendarEvents: GoogleCalendarEventItem[];
  pendingTasks: DayTask[];
  language: AppLanguage;
  activeLocation: GeoLocation;
  lifeProfile: LifeProfile;
  needsAuth: boolean;
  isLoggingIn: boolean;
  loadingEvents: boolean;
  onSignInClick: () => void;
  onRefreshWorkspace: () => Promise<void>;
}> = ({
  calendarEvents,
  pendingTasks,
  language,
  activeLocation,
  lifeProfile,
  needsAuth,
  isLoggingIn,
  loadingEvents,
  onSignInClick,
  onRefreshWorkspace,
}) => {
  const tz = activeLocation.timeZone || lifeProfile.currentTimeZone || DEFAULT_TZ;

  const nextItems = useMemo<GlanceItem[]>(() => {
    const now = Date.now();
    const todayIso = getDateIsoInTimeZone(tz, new Date(now));
    const upcomingEvents: GlanceItem[] = calendarEvents
      .filter((ev) => {
        if (ev.isAllDay) {
          const startDate = ev.start.slice(0, 10);
          const endDate = (ev.end || ev.start).slice(0, 10);
          return endDate > startDate ? endDate > todayIso : startDate >= todayIso;
        }
        const endMs = toSortMs(ev.end ?? ev.start, tz);
        return endMs >= now - 5 * 60_000;
      })
      .map((ev) => ({
        kind: 'event',
        id: `ev-${ev.calendarId ?? 'primary'}-${ev.id}`,
        title: ev.summary,
        start: ev.start,
        end: ev.end,
        isAllDay: ev.isAllDay,
        sortMs: toSortMs(ev.start, tz),
      }));

    const taskItems: GlanceItem[] = pendingTasks.map((t) => {
      const date = t.scheduledDate ?? t.dueDate;
      return {
        kind: 'task',
        id: `task-${t.id}`,
        title: t.title,
        date,
        sortMs: toSortMs(date, tz),
      };
    });

    return [...upcomingEvents, ...taskItems]
      .sort((a, b) => a.sortMs - b.sortMs)
      .slice(0, MAX_GLANCE_ITEMS);
  }, [calendarEvents, pendingTasks]);

  return (
    <section aria-labelledby="assistant-today-heading" className="space-y-3 border-t border-hairline pt-4">
      <div className="flex items-center justify-between gap-2">
        <h3 id="assistant-today-heading" className="text-sm font-semibold text-ink">
          النهارده
        </h3>
        {!needsAuth && (
          <GlassButton
            variant="ghost"
            size="icon"
            onClick={() => void onRefreshWorkspace()}
            aria-label="تحديث المواعيد والمهام"
            title="تحديث المواعيد والمهام"
          >
            <RefreshCw strokeWidth={1.75} className={`size-4 ${loadingEvents ? 'animate-spin' : ''}`} aria-hidden="true" />
          </GlassButton>
        )}
      </div>

      {needsAuth ? (
        <div className="space-y-2.5 rounded-xl border border-hairline bg-[var(--bg-surface)] p-3 text-xs text-[var(--text-muted)]">
          <p className="leading-relaxed">
            سجّل الدخول بحساب <bdi dir="ltr">Google</bdi> لعرض مواعيدك ومهامك القادمة.
          </p>
          <GlassButton
            variant="default"
            size="md"
            onClick={onSignInClick}
            disabled={isLoggingIn}
            className="w-full text-xs"
          >
            {isLoggingIn ? 'جارٍ الاتصال' : <>تسجيل الدخول بحساب <bdi dir="ltr">Google</bdi></>}
          </GlassButton>
        </div>
      ) : nextItems.length === 0 ? (
        <p className="rounded-xl border border-hairline bg-[var(--bg-surface)] px-3.5 py-3 text-xs text-[var(--text-muted)]">
          لا توجد مواعيد أو مهام قريبة.
        </p>
      ) : (
        <ul className="space-y-2">
          {nextItems.map((item) => (
            <li
              key={item.id}
              className="flex items-start gap-2.5 rounded-xl border border-hairline bg-[var(--bg-surface)] px-3 py-2.5 text-xs"
            >
              {item.kind === 'event' ? (
                <Calendar strokeWidth={1.75} className="mt-0.5 size-4 shrink-0 text-[var(--dr-aqua)]" aria-hidden="true" />
              ) : (
                <Circle strokeWidth={1.75} className="mt-0.5 size-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
              )}
              <div className="min-w-0 flex-1 space-y-1">
                <TruncatedTitle className="font-medium leading-snug text-ink">{item.title}</TruncatedTitle>
                {item.kind === 'event' ? (
                  <div className="font-mono-tabular text-[11px] text-[var(--dr-aqua)]">
                    {item.end && !item.isAllDay ? (
                      <TimeRange
                        from={formatIsoTo12h(item.start, language, { timeZone: tz })}
                        to={formatIsoTo12h(item.end, language, { includeDate: false, timeZone: tz })}
                      />
                    ) : (
                      <TimeText value={formatIsoTo12h(item.start, language, { timeZone: tz })} />
                    )}
                  </div>
                ) : item.date ? (
                  <div className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                    <bdi dir="ltr">{item.date}</bdi>
                  </div>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};
