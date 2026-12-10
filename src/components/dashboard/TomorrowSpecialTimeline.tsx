import React from 'react';
import { Trash2, Calendar, ExternalLink } from 'lucide-react';
import { formatIsoTo12h } from '../../engines/prayerEngine';
import { resolveDisplayEventDescription } from '../../utils/eventDefaultDescription';
import type { DashboardController } from './useDashboardController';

/** المميز tab: non-routine events of the next 7 days. غداً renders TomorrowTimeline. */
export const TomorrowSpecialTimeline: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    language, calendarConnected, calendarUserEmail, activeTimeZone, todayCairoIso, setConfirmDeleteGoogleEv, tomorrowCairoIso, nonRoutineUpcomingEvents, getEventCairoDateIso, formatCairoDayHeading, resolveCalendarEventText,
  } = d;
  return (
    <>
      {/* Non-Routine / Special Upcoming Events (7 days) */}
              <div className="mt-4">
                {!calendarConnected ? (
                  <div className="py-6 text-center text-xs text-zinc-500">
                    سجّل الدخول بحساب Google لعرض المواعيد المميزة.
                  </div>
                ) : nonRoutineUpcomingEvents.length === 0 ? (
                  <div className="py-6 text-center text-xs text-zinc-500">
                    لا توجد مواعيد استثنائية خلال الأيام الـ 7 القادمة.
                  </div>
                ) : (
                  <div className="divide-y divide-white/[0.06]">
                    {nonRoutineUpcomingEvents.map((ev) => {
                      const { title, detail } = resolveCalendarEventText(ev);
                      const evDateIso = getEventCairoDateIso(ev.start);
                      const dayLabel =
                        evDateIso === todayCairoIso
                          ? 'اليوم'
                          : evDateIso === tomorrowCairoIso
                            ? 'غداً'
                            : formatCairoDayHeading(evDateIso);
                      return (
                        <div
                          key={`sp-${ev.calendarId ?? 'primary'}-${ev.id}`}
                          className="py-3 flex items-start justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: ev.calendarColor || 'var(--dr-aqua)' }}
                              />
                              <span className="font-semibold text-white break-words">{title}</span>
                              <span className="text-xs font-medium text-amber-300">
                                · {dayLabel}
                              </span>
                              {ev.calendarTitle && ev.calendarTitle !== calendarUserEmail && (
                                <span className="text-xs text-zinc-500">· {ev.calendarTitle}</span>
                              )}
                            </div>
                            <div className="text-xs text-zinc-400 mt-1 leading-relaxed line-clamp-2">
                              {resolveDisplayEventDescription(title, detail)}
                            </div>
                            <div className="font-mono-tabular text-xs text-[var(--dr-aqua)] mt-1 whitespace-nowrap">
                              {ev.isAllDay
                                ? `${dayLabel} · طوال اليوم`
                                : `${formatIsoTo12h(ev.start, language, { timeZone: activeTimeZone })}${
                                    ev.end
                                      ? ` – ${formatIsoTo12h(ev.end, language, { includeDate: false, timeZone: activeTimeZone })}`
                                      : ''
                                  }`}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {ev.htmlLink && (
                              <a
                                href={ev.htmlLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="min-h-[44px] min-w-[44px] sm:min-h-[34px] sm:min-w-[34px] flex items-center justify-center rounded-xl text-[var(--dr-success)] hover:bg-white/10"
                                title="فتح في Google Calendar"
                              >
                                <ExternalLink strokeWidth={1.75} className="w-4 h-4" />
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteGoogleEv(ev)}
                              className="min-h-[44px] min-w-[44px] sm:min-h-[34px] sm:min-w-[34px] flex items-center justify-center rounded-xl text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                              title="حذف"
                            >
                              <Trash2 strokeWidth={1.75} className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
    </>
  );
};
