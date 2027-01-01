/** Calendar events worth surfacing: recurring or routine-looking events are filtered out. Pure. */
import type { GoogleCalendarEventItem } from '../../types/dayrhythm';
import { isAllDayLike, isDayLongEvent } from '../../engines/rhythm/eventOnDate';

const ROUTINE_KEYWORDS =
  /(نوم|استيقاظ|الصلوات|صلاة|صلاه|الفجر|الظهر|العصر|المغرب|العشاء|الوتر|وتر|الضحى|قيام|تراويح|الجمعة|سنن|أذكار|اذكار|قرآن|قران|ورد|شرب|ماء|ماية|مياه|ترطيب|فطار|إفطار|افطار|غداء|عشاء|سحور|وجبة|تنظيف|ترتيب|الأوضة|الاوضة|اوضة|أوضة|الغرفة|الغرفه|غرفة|غرفه|مذاكرة|مراجعة|جيم|تمرين|رياضة|مشي|روتين|قيلولة|استحمام|دش|مكمل|فيتامين|بذور اليقطين|دواء|علاج|قهوة|شاي)/i;

type DateIsoOf = (isoStr: string) => string;

/** Recurring, repeated on 2+ days, or matching a routine keyword. */
export function buildRoutineEventTest(
  events: GoogleCalendarEventItem[], dateIsoOf: DateIsoOf, titleOf: (ev: GoogleCalendarEventItem) => string
): (ev: GoogleCalendarEventItem) => boolean {
  const signatureDays = new Map<string, Set<string>>();
  const signature = (ev: GoogleCalendarEventItem): string =>
    titleOf(ev).toLowerCase().replace(/\d{1,2}:\d{2}\s*(ص|م|am|pm)?/gi, '').replace(/\s+/g, ' ').trim()
    || (ev.summary || '').trim().toLowerCase();
  for (const ev of events) {
    const dayIso = dateIsoOf(ev.start);
    if (!dayIso) continue;
    const sig = signature(ev);
    const days = signatureDays.get(sig) ?? new Set<string>();
    days.add(dayIso);
    signatureDays.set(sig, days);
  }
  return (ev) => {
    if (ev.isRecurring || ev.recurringEventId) return true;
    const sig = signature(ev);
    return (signatureDays.get(sig)?.size ?? 1) >= 2 || ROUTINE_KEYWORDS.test(sig);
  };
}

/** Non-routine events from today through 7 days ahead that have not ended, by day then start. */
export function selectNonRoutineUpcomingEvents(
  events: GoogleCalendarEventItem[], todayIso: string, nowMs: number,
  dateIsoOf: DateIsoOf, isRoutine: (ev: GoogleCalendarEventItem) => boolean
): GoogleCalendarEventItem[] {
  const limit = new Date(`${todayIso}T00:00:00Z`);
  limit.setUTCDate(limit.getUTCDate() + 7);
  const limitIso = limit.toISOString().slice(0, 10);
  const startKey = (ev: GoogleCalendarEventItem) => {
    if (ev.isAllDay) return 0;
    const t = new Date(ev.start).getTime();
    return Number.isNaN(t) ? 0 : t;
  };
  const effectiveDay = (ev: GoogleCalendarEventItem) => {
    const startIso = dateIsoOf(ev.start) || '';
    if (isAllDayLike(ev) && startIso < todayIso) return todayIso;
    return startIso;
  };
  return events
    .filter((ev) => {
      const dayIso = dateIsoOf(ev.start);
      if (!dayIso || dayIso > limitIso) return false;
      if (ev.isAllDay) {
        const endIso = ev.end ? dateIsoOf(ev.end) : '';
        const spans = endIso && endIso > dayIso ? endIso > todayIso : dayIso >= todayIso;
        return spans && !isRoutine(ev);
      }
      if (dayIso < todayIso && !isDayLongEvent(ev)) return false;
      const endMs = ev.end ? new Date(ev.end).getTime() : NaN;
      return !(endMs <= nowMs) && !isRoutine(ev);
    })
    .sort((a, b) => {
      const da = effectiveDay(a);
      const db = effectiveDay(b);
      return da !== db ? (da < db ? -1 : 1) : startKey(a) - startKey(b);
    });
}
