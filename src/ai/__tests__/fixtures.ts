import { calculateEgyptianPrayerTimes } from '../../engines/prayerEngine';
import { DEFAULT_LIFE_PROFILE, computeDailyRhythmPlan } from '../../engines/lifeRhythmEngine';
import type { ChatRequestPayload } from '../../services/gemini/config';
import { DEFAULT_SUNLIGHT_SETTINGS } from '../../types/dayrhythm';

export const NOW = new Date('2026-12-08T08:00:00Z');
export const TODAY = '2026-12-08';
const timeZone = 'Africa/Cairo';
const location = { id: 'cairo', nameAr: 'القاهرة', nameEn: 'Cairo', lat: 30.04, lng: 31.24, timeZone, tzOffsetHours: 2 };
const prayers = calculateEgyptianPrayerTimes(location, NOW, DEFAULT_LIFE_PROFILE.adhanLeadMinutes);
const plan = computeDailyRhythmPlan(DEFAULT_LIFE_PROFILE, prayers, { todayWeekday: 2, tomorrowWeekday: 3 });

const task = (i: number, scheduledDate?: string) => ({
  id: `t${i}`, title: `مهمة رقم ${i}`, listId: 'عام', completed: false, priority: 'medium' as const,
  subtasks: [], createdAt: 1, updatedAtMs: 2, ...(scheduledDate ? { scheduledDate, scheduledTime: '13:00' } : {}),
});

/** A busy day: six tasks today and four undated ones. */
export function busyPayload(message = 'رتب يومي'): ChatRequestPayload {
  return {
    message,
    settingsSnapshot: { lifeProfile: DEFAULT_LIFE_PROFILE },
    localReadState: {
      day: {
        dateIso: TODAY, location, timeZone, plan, prayers, sunSessions: [], sunlightSettings: DEFAULT_SUNLIGHT_SETTINGS,
        blocks: [], hydrationHistory: [], weather: null,
        sync: { status: 'online', lastSyncedAt: null, pendingQueueCount: 0 },
      },
      dayTasks: [...Array.from({ length: 6 }, (_, i) => task(i, TODAY)), ...Array.from({ length: 4 }, (_, i) => task(i + 6))],
      medications: [], habits: [], resolvedHabits: [], calendarEvents: [],
    },
  };
}
