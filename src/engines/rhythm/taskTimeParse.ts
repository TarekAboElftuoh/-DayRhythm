import type { GoogleTaskItem } from '../../types/dayrhythm';
import { parseIsoToTimeZoneInfo } from '../prayerEngine';

/** Task duration persisted in Google Task notes as `⏱ 45m` (or `⏱ 45د`); null when absent. */
export function parseTaskDurationMin(task: { notes?: string; title?: string }): number | null {
  const m = `${task.notes || ''} ${task.title || ''}`.match(/⏱\s*(\d{1,3})\s*(?:m|د)/);
  if (!m) return null;
  return Math.min(480, Math.max(5, Number(m[1])));
}

export function parseTaskMinutesForTimeline(
  task: GoogleTaskItem,
  todayIso: string,
  timeZone = 'Africa/Cairo'
): { startMin: number; hasExplicitTime: boolean } | null {
  if (task.status === 'completed') return null;
  if (task.due) {
    const dueDateOnly = task.due.slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(dueDateOnly) && dueDateOnly !== todayIso) {
      return null;
    }
    const timePartMatch = task.due.match(/T(\d{2}):(\d{2})/);
    if (timePartMatch && !(timePartMatch[1] === '00' && timePartMatch[2] === '00')) {
      const parsed = parseIsoToTimeZoneInfo(task.due, timeZone);
      if (parsed && parsed.dateIso === todayIso) {
        return { startMin: parsed.minutesSinceMidnight, hasExplicitTime: true };
      }
    }
  }
  const combined = `${task.notes || ''} ${task.title || ''}`;
  const tagged24 = combined.match(/(?:⏰|@|\[)\s*(\d{1,2}):(\d{2})\s*\]?/);
  if (tagged24) {
    const h = Number(tagged24[1]);
    const m = Number(tagged24[2]);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return { startMin: h * 60 + m, hasExplicitTime: true };
    }
  }
  const time12Match = combined.match(/(\d{1,2}):(\d{2})\s*(ص|صباحاً|صباحا|م|مساءً|مساءا|مساء|am|pm)\b/i);
  if (time12Match) {
    let h = Number(time12Match[1]);
    const m = Number(time12Match[2]);
    const marker = time12Match[3].toLowerCase();
    const isPm = marker.startsWith('م') || marker === 'pm';
    if (h >= 1 && h <= 12 && m >= 0 && m <= 59) {
      if (isPm && h !== 12) h += 12;
      if (!isPm && h === 12) h = 0;
      return { startMin: h * 60 + m, hasExplicitTime: true };
    }
  }
  const plain24 = combined.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (plain24) {
    return { startMin: Number(plain24[1]) * 60 + Number(plain24[2]), hasExplicitTime: true };
  }
  if (task.due && task.due.slice(0, 10) === todayIso) {
    return { startMin: -1, hasExplicitTime: false };
  }
  return null;
}
