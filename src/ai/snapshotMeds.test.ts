import { describe, expect, it } from 'vitest';
import { calculateEgyptianPrayerTimes, formatMinutes24h } from '../engines/prayerEngine';
import { DEFAULT_LIFE_PROFILE, computeDailyRhythmPlan } from '../engines/lifeRhythmEngine';
import { resolveMedAnchorMinutes } from '../engines/rhythm/medAnchorEdge';
import type { ChatRequestPayload } from '../services/gemini/config';
import { DEFAULT_SUNLIGHT_SETTINGS, type MedicationItem } from '../types/dayrhythm';
import type { SnapshotContext } from './liveSnapshot';
import { pendingMedDoses } from './snapshotMeds';

const now = new Date('2026-12-08T08:00:00Z');
const dateIso = '2026-12-08';
const timeZone = 'Africa/Cairo';
const location = { id: 'cairo', nameAr: 'القاهرة', nameEn: 'Cairo', lat: 30.04, lng: 31.24, timeZone, tzOffsetHours: 2 };
const prayers = calculateEgyptianPrayerTimes(location, now, DEFAULT_LIFE_PROFILE.adhanLeadMinutes);
const plan = computeDailyRhythmPlan(DEFAULT_LIFE_PROFILE, prayers, { todayWeekday: 2, tomorrowWeekday: 3 });
const anchor = { ref: 'wake', edge: 'after', offsetMin: 30 } as const;
const local: MedicationItem = {
  id: 'm1', name: 'Med', time24: '03:00', times24: ['03:00'], doseNote: '', takenDateKey: '', calendarEventId: '',
  doseAnchors: { '03:00': anchor },
};

function ctxOf(withDay: boolean): SnapshotContext {
  const payload: ChatRequestPayload = {
    message: 't',
    settingsSnapshot: { lifeProfile: DEFAULT_LIFE_PROFILE, appSettings: {} },
    medications: [{ id: 'm1', name: 'Med', time24: '03:00', times24: ['03:00'] }],
    localReadState: {
      day: withDay ? {
        dateIso, location, timeZone, plan, prayers, sunSessions: [], sunlightSettings: DEFAULT_SUNLIGHT_SETTINGS,
        blocks: [], hydrationHistory: [], weather: null, sync: { status: 'online', lastSyncedAt: null, pendingQueueCount: 0 },
      } : undefined,
      calendarEvents: [], dayTasks: [], medications: [local], habits: [], resolvedHabits: [],
    },
  };
  return { payload, now, todayIso: dateIso };
}

describe('pendingMedDoses', () => {
  it('uses the anchored time (smart-shifted out of prayer window) when day context exists', () => {
    const rawAnchor = resolveMedAnchorMinutes(anchor, {
      prayers, plan: { dayStartMin: plan.dayStartMin, bedtimeMin: plan.bedtimeMin, weekday: plan.weekday },
      profile: DEFAULT_LIFE_PROFILE,
    });
    expect(formatMinutes24h(rawAnchor ?? 0)).toBe('05:20');
    const [item] = pendingMedDoses(ctxOf(true), 2, 0);
    expect(item.due).toEqual(['05:00']);
  });

  it('falls back to nominal times24 without day context', () => {
    const [item] = pendingMedDoses(ctxOf(false), 2, 4 * 60);
    expect(item.due).toEqual(['03:00']);
    expect(item.late).toBe(true);
  });
});
