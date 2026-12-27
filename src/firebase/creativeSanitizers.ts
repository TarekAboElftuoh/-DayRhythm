import type { CreativeActivityItem, CreativeCadence } from '../types/dayrhythm';
import { DATE_KEY_RE, TIME_24_RE, VALID_CADENCES, sanitizeIdToken } from './sanitizeShared';

function clampIntLocal(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function sanitizeCreativeActivityId(rawId: string): string {
  return sanitizeIdToken(rawId, 'act');
}

export function sanitizeCreativeActivityItem(
  raw: Partial<CreativeActivityItem>
): CreativeActivityItem {
  const id = sanitizeCreativeActivityId(raw.id || `act_${Date.now().toString(36)}`);
  const name = String(raw.name ?? '').trim().slice(0, 80) || 'نشاط إبداعي';
  const emoji = String(raw.emoji ?? '🎨').trim().slice(0, 16) || '🎨';
  const cadence: CreativeCadence =
    raw.cadence && VALID_CADENCES.includes(raw.cadence) ? raw.cadence : 'weekly';
  const fallbackGoal = cadence === 'daily' ? 1 : cadence === 'monthly' ? 8 : 3;
  const goalCount = clampIntLocal(raw.goalCount ?? raw.weeklyGoalSessions, 1, 31, fallbackGoal);
  const weeklyGoalSessions = clampIntLocal(
    raw.weeklyGoalSessions ?? Math.min(14, goalCount),
    1,
    14,
    Math.min(14, goalCount)
  );
  const sessionMinutes = clampIntLocal(raw.sessionMinutes, 15, 240, 45);
  const loggedDates: string[] = [];
  if (Array.isArray(raw.loggedDates)) {
    for (const d of raw.loggedDates) {
      const s = String(d ?? '').trim();
      if (DATE_KEY_RE.test(s) && !loggedDates.includes(s)) {
        loggedDates.push(s);
      }
    }
  }
  loggedDates.sort();
  const trimmedDates = loggedDates.slice(-31);
  const rawSched = String(raw.scheduledTime24 ?? '').trim();
  const scheduledTime24 = TIME_24_RE.test(rawSched) ? rawSched : '';
  const calendarEventId = String(raw.calendarEventId ?? '').trim().slice(0, 128);
  const rawExpires = String(raw.expiresOnDate ?? '').trim();
  const expiresOnDate = DATE_KEY_RE.test(rawExpires) ? rawExpires : '';
  return {
    id,
    name,
    emoji,
    cadence,
    goalCount,
    weeklyGoalSessions,
    sessionMinutes,
    loggedDates: trimmedDates,
    scheduledTime24,
    calendarEventId,
    expiresOnDate,
  };
}
