import {
  CalendarActionProposal,
  CalendarTombstone,
  CreativeActivityItem,
  DynamicHabit,
  GoogleCalendarEventItem,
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
import {
  getDateIsoInTimeZone,
  getNowMinutesInTimeZone,
  getTimeZoneOffsetString,
  parseIsoToTimeZoneInfo,
} from '../../engines/prayerEngine';
import { clearGeminiClientCache } from '../../services/api/cache';
import { sanitizePersistedChats } from '../../services/api/chatMessages';
import { formatUtcOffsetForIso } from './storage';

export function resolveCalendarActionTargets(
  actions: CalendarActionProposal[],
  knownEvents: GoogleCalendarEventItem[]
): CalendarActionProposal[] {
  const norm = (s: string | undefined) => (s || '').replace(/\s+/g, ' ').trim();
  return actions.map((act) => {
    // The writer would clamp "25:00" or turn "noon" into 09:00: refuse the whole card instead.
    if (act.operation !== 'delete' && act.startTime24 && !/^([01]?\d|2[0-3]):[0-5]\d$/.test(act.startTime24)) {
      throw new Error(`وقت غير صالح «${act.startTime24}» — حدّد الساعة والدقيقة`);
    }
    if (act.operation !== 'delete' && act.operation !== 'update' && act.operation !== 'shift') {
      return act;
    }
    const byId = act.eventId ? knownEvents.find((e) => e.id === act.eventId) : undefined;
    if (byId) {
      const finalId =
        act.applyToAllDays && byId.recurringEventId
          ? byId.recurringEventId
          : act.applyToAllDays && byId.id.includes('_')
            ? byId.id.split('_')[0]
            : byId.id;
      return { ...act, eventId: finalId, calendarId: byId.calendarId || act.calendarId };
    }
    const title = norm(act.title);
    let candidates = knownEvents.filter((e) => norm(e.summary) === title);
    if (act.dateIso && candidates.length > 1) {
      const sameDay = candidates.filter((e) => String(e.start).startsWith(act.dateIso!));
      if (sameDay.length > 0) candidates = sameDay;
    }
    if (candidates.length === 1) {
      const target = candidates[0];
      const finalId =
        act.applyToAllDays && target.recurringEventId
          ? target.recurringEventId
          : act.applyToAllDays && target.id.includes('_')
            ? target.id.split('_')[0]
            : target.id;
      return { ...act, eventId: finalId, calendarId: target.calendarId || act.calendarId };
    }
    throw new Error(
      candidates.length === 0
        ? `لم أجد موعدًا باسم «${title}» — حدّث التقويم وأعد المحاولة`
        : `توجد عدة مواعيد باسم «${title}» — حدّد اليوم والوقت بدقة`
    );
  });
}

/**
 * "Remind me in 5 minutes": Gemini only says how many minutes; the start time is computed here from
 * the device clock. Asking the model to do the clock arithmetic itself produced reminders at the
 * wrong time (a 5-minute request landed 10 minutes later).
 */
export function resolveRelativeCalendarStarts(
  actions: CalendarActionProposal[],
  timeZone: string
): CalendarActionProposal[] {
  return actions.map((act) => {
    const mins = Number(act.startInMinutes);
    if (!Number.isFinite(mins) || mins <= 0 || mins > 7 * 24 * 60) return act;
    // Round to the nearest whole minute (events are minute-precise).
    const target = new Date(Date.now() + Math.round(mins) * 60_000 + 30_000);
    const minuteOfDay = getNowMinutesInTimeZone(timeZone, target);
    const hh = String(Math.floor(minuteOfDay / 60)).padStart(2, '0');
    const mm = String(minuteOfDay % 60).padStart(2, '0');
    return {
      ...act,
      dateIso: getDateIsoInTimeZone(timeZone, target),
      startTime24: `${hh}:${mm}`,
      durationMinutes:
        typeof act.durationMinutes === 'number' && act.durationMinutes >= 0
          ? act.durationMinutes
          : 15,
    };
  });
}

export interface QueuedGoogleOp {
  id: string;
  kind: 'calendar' | 'tasks';
  actions: CalendarActionProposal[] | TaskActionProposal[];
  createdAtMs: number;
}

export interface FailedGoogleOp extends QueuedGoogleOp {
  status: number;
  errorMessage: string;
  failedAtMs: number;
}

export const GOOGLE_OFFLINE_QUEUE_KEY = 'dayrhythm_google_offline_queue_v1';
export const GOOGLE_FAILED_EDITS_KEY = 'dayrhythm_google_failed_edits_v1';

export function readGoogleOfflineQueue(): QueuedGoogleOp[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(GOOGLE_OFFLINE_QUEUE_KEY) || '[]');
    return Array.isArray(parsed) ? (parsed as QueuedGoogleOp[]) : [];
  } catch {
    return [];
  }
}

export function writeGoogleOfflineQueue(queue: QueuedGoogleOp[]): void {
  try {
    if (queue.length === 0) localStorage.removeItem(GOOGLE_OFFLINE_QUEUE_KEY);
    else localStorage.setItem(GOOGLE_OFFLINE_QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // ignore storage errors
  }
}

export function readGoogleFailedEdits(): FailedGoogleOp[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(GOOGLE_FAILED_EDITS_KEY) || '[]');
    return Array.isArray(parsed) ? (parsed as FailedGoogleOp[]) : [];
  } catch {
    return [];
  }
}

export function writeGoogleFailedEdits(ops: FailedGoogleOp[]): void {
  try {
    if (ops.length === 0) localStorage.removeItem(GOOGLE_FAILED_EDITS_KEY);
    else localStorage.setItem(GOOGLE_FAILED_EDITS_KEY, JSON.stringify(ops));
  } catch {
    // ignore storage errors
  }
}

export function getErrorHttpStatus(err: unknown): number | undefined {
  const s = (err as { status?: unknown } | null)?.status;
  return typeof s === 'number' && Number.isFinite(s) ? s : undefined;
}

export function isAuthFailure(err: unknown): boolean {
  if (getErrorHttpStatus(err) === 401) return true;
  if (!(err instanceof Error)) return false;
  return err.message === GOOGLE_SESSION_EXPIRED_AR || /تسجيل الدخول بحساب Google/.test(err.message);
}

/** fetch() rejects with a TypeError ("Failed to fetch" / "Load failed") when there is no network. */
export function isNetworkFailure(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  return err instanceof TypeError && /fetch|network|load failed/i.test(err.message);
}

export const GOOGLE_SESSION_EXPIRED_AR =
  'تعذر حفظ التعديل في Google الآن';

