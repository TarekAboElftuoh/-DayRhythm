import {
  CalendarActionProposal,
  CalendarTombstone,
  CreativeActivityItem,
  DynamicHabit,
  GoogleCalendarEventItem,
  GoogleTaskItem,
  HydrationDayLog,
  MemoryItem,
  PeriodicRitualStatus,
  PersistedChatMessage,
  ScheduleBlock,
  SharedChangelogEntry,
  SilentNotificationItem,
  TaskActionProposal,
} from '../../types/dayrhythm';
import type { CapsulePrefs } from '../../components/FloatingPiPCapsule';
import { DEFAULT_CREATIVE_ACTIVITIES, DEFAULT_HABITS, DEFAULT_MEMORIES, type SyncedRhythmPayload } from '../../firebase/typesAndDefaults';
import { sanitizeCreativeActivityItem, sanitizeDynamicHabit } from '../../firebase/habitSanitizers';
import { sanitizeMemoryItem } from '../../firebase/memoriesRepo';
import { MEDS_STORAGE_KEY } from '../../hooks/useMedications';
import {
  getDateIsoInTimeZone,
  getNowMinutesInTimeZone,
  getTimeZoneOffsetString,
  parseIsoToTimeZoneInfo,
} from '../../engines/prayerEngine';
import { clearGeminiClientCache } from '../../services/api/cache';
import { sanitizePersistedChats } from '../../services/api/chatMessages';
import {
  addDaysIso,
  emptyHydrationDay,
  resizeDayToTarget,
  withRealDateKeys,
} from '../../engines/hydration/hydrationDays';

export function getLast7DayLabels(timeZone = 'Africa/Cairo'): string[] {
  const now = new Date();
  const map: Record<string, string> = {
    Sun: 'الأحد',
    Mon: 'الإثنين',
    Tue: 'الثلاثاء',
    Wed: 'الأربعاء',
    Thu: 'الخميس',
    Fri: 'الجمعة',
    Sat: 'السبت',
  };
  return Array.from({ length: 7 }, (_, i) => {
    if (i === 6) return 'اليوم';
    const d = new Date(now.getTime() - (6 - i) * 86_400_000);
    let weekdayEn = '';
    try {
      weekdayEn = new Intl.DateTimeFormat('en-US', {
        timeZone,
        weekday: 'short',
      }).format(d);
    } catch {
      weekdayEn = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Africa/Cairo',
        weekday: 'short',
      }).format(d);
    }
    return map[weekdayEn] ?? 'يوم';
  });
}

export function buildInitialHydrationHistory(
  targetCups: number,
  timeZone = 'Africa/Cairo'
): HydrationDayLog[] {
  const labels = getLast7DayLabels(timeZone);
  const todayIso = getDateIsoInTimeZone(timeZone);
  return labels.map((labelAr, idx) => emptyHydrationDay(addDaysIso(todayIso, idx - 6), labelAr, targetCups));
}

/** Returns `history` itself when nothing changes. Each day keeps its own target and real date. */
export function rollOverHydrationHistoryIfNeeded(
  history: HydrationDayLog[],
  targetCups: number,
  timeZone = 'Africa/Cairo'
): HydrationDayLog[] {
  const todayIso = getDateIsoInTimeZone(timeZone);
  const labels = getLast7DayLabels(timeZone);
  const dated = withRealDateKeys(history, addDaysIso(todayIso, -1));
  const last = dated[dated.length - 1];
  // The date moved back (travel / clock fix): never roll backwards.
  if (last && last.dateKey > todayIso) return dated;
  if (last && last.dateKey === todayIso) {
    if (dated.every((d, i) => d.labelAr === (labels[i] ?? d.labelAr))) return dated;
    return dated.map((d, idx) => ({ ...d, labelAr: labels[idx] ?? d.labelAr }));
  }
  // New day(s) started: keep the days still inside the window, missed days are empty.
  const byDate = new Map(dated.map((d) => [d.dateKey, d]));
  return labels.map((labelAr, idx) => {
    const dateKey = addDaysIso(todayIso, idx - 6);
    const kept = byDate.get(dateKey);
    return kept ? { ...kept, labelAr } : emptyHydrationDay(dateKey, labelAr, targetCups);
  });
}

/** Rolls the window forward, then gives today (only today) the plan's target. */
export function syncTodayHydration(
  history: HydrationDayLog[],
  targetCups: number,
  timeZone = 'Africa/Cairo'
): HydrationDayLog[] {
  const rolled = rollOverHydrationHistoryIfNeeded(history, targetCups, timeZone);
  const today = rolled[rolled.length - 1];
  if (!today || today.dateKey !== getDateIsoInTimeZone(timeZone)) return rolled;
  const resized = resizeDayToTarget(today, targetCups);
  return resized === today ? rolled : [...rolled.slice(0, -1), resized];
}

/**
 * Gemini sometimes invents an event id (e.g. "test_event_123") when the target event was not in
 * its context. Google then answers 404 on DELETE, which the executor treats as "already deleted",
 * so the user saw "done" while nothing changed. Resolve every update/delete target against the
 * events we actually fetched: exact id first, then exact title (+ date when given), and refuse
 * clearly when the event can't be found or the title is ambiguous.
 */
