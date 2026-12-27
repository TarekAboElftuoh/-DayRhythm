import { describe, expect, it, vi } from 'vitest';
import { calculateEgyptianPrayerTimes } from '../engines/prayerEngine';
import { DEFAULT_LIFE_PROFILE, computeDailyRhythmPlan } from '../engines/lifeRhythmEngine';
import type { ChatRequestPayload } from '../services/gemini/config';
import { DEFAULT_SUNLIGHT_SETTINGS } from '../types/dayrhythm';
import { runDirectAction } from './registry';
import { getLiveSnapshotObject } from './liveSnapshot';
import './snapshotSlices';

vi.mock('./memoryStore', () => ({
  getCloudMemories: () => [
    { id: 'cloud', kind: 'rule', text: 'No meetings after Iftar', trigger: 'fasting', source: 'user' },
  ],
}));

const now = new Date('2026-12-08T08:00:00Z');
const dateIso = '2026-12-08';
const timeZone = 'Africa/Cairo';
const location = { id: 'cairo', nameAr: 'القاهرة', nameEn: 'Cairo', lat: 30.04, lng: 31.24, timeZone, tzOffsetHours: 2 };
const prayers = calculateEgyptianPrayerTimes(location, now, DEFAULT_LIFE_PROFILE.adhanLeadMinutes);
const plan = computeDailyRhythmPlan(DEFAULT_LIFE_PROFILE, prayers, { todayWeekday: 2, tomorrowWeekday: 3 });

const payload: ChatRequestPayload = {
  message: 'Test read tools',
  settingsSnapshot: { lifeProfile: DEFAULT_LIFE_PROFILE, appSettings: { waterRemindersEnabled: true } },
  memories: [
    { id: 'legacy-duplicate', category: 'schedule', ruleText: 'No meetings after Iftar' },
    { id: 'legacy', category: 'schedule', ruleText: 'Avoid running when fasting' },
    { id: 'other', category: 'schedule', ruleText: 'Study at noon' },
  ],
  localReadState: {
    day: {
      dateIso, location, timeZone, plan: { ...plan, hydrationSlots: [
        { cupIndex: 1, timeMinutes: 620, windowAr: '', noteAr: '' },
        { cupIndex: 2, timeMinutes: 660, windowAr: '', noteAr: '' },
      ] }, prayers, sunSessions: [], sunlightSettings: DEFAULT_SUNLIGHT_SETTINGS, blocks: [],
      hydrationHistory: [
        { dateKey: 'day-1', labelAr: '', cupsLogged: 2, targetCups: 3, slots: [true, true, false] },
        { dateKey: dateIso, labelAr: '', cupsLogged: 1, targetCups: 3, slots: [true, false, false] },
      ],
      weather: {
        currentTempC: 21, maxTempC: 23, weatherCode: 1, conditionAr: '', icon: '', heatBonusMl: 0,
        heatNoteAr: '', fetchedAtIso: now.toISOString(),
        hourly: [{ hour: 10, tempC: 19, uvIndex: 2, cloudCover: 14 }],
      },
      sync: { status: 'revoked', lastSyncedAt: '2026-12-08T06:00:00Z', pendingQueueCount: 2 },
    },
    dayTasks: [
      { id: 'scheduled', title: 'Scheduled task', listId: 'عام', completed: true, priority: 'high', subtasks: [],
        createdAt: 1, updatedAtMs: 2, scheduledDate: dateIso, dueDate: '2026-12-07', scheduledTime: '09:00', dueTime: '10:00', durationMin: 15 },
      { id: 'earlier', title: 'Earlier task', listId: 'بيت', completed: false, priority: 'medium', subtasks: [],
        createdAt: 1, updatedAtMs: 2, scheduledDate: '2026-12-07', scheduledTime: '12:00' },
      // A deadline without a schedule is not on that day.
      { id: 'deadline-only', title: 'Deadline task', listId: 'بيت', completed: false, priority: 'medium', subtasks: [],
        createdAt: 1, updatedAtMs: 2, dueDate: '2026-12-07', dueTime: '12:00' },
    ],
    resolvedHabits: [],
    medications: [{
      id: 'med', name: 'Test medication', time24: '08:00', doseNote: '', takenDateKey: '', calendarEventId: '',
      doseLog: { '2026-12-07': ['08:00~'] },
    }],
    habits: [{ id: 'habit', title: 'Read', status: 'active', anchor: 'after-wake', durationMin: 15, completedDates: ['2026-12-07'] }],
    calendarEvents: [
      { id: 'all-day', summary: 'Past event', description: '', start: '2026-12-07', end: dateIso, isAllDay: true },
      { id: 'ends-midnight', summary: 'Past event', description: '', start: '2026-12-07T20:00:00Z', end: '2026-12-07T22:00:00Z' },
      { id: 'crosses-midnight', summary: 'Overnight', description: '', start: '2026-12-07T21:30:00Z', end: '2026-12-07T22:30:00Z' },
    ],
  },
};

const read = (name: string, args: Record<string, unknown>) => runDirectAction({ name, args }, { payload, now });

describe('Gemini read tools and snapshot slices', () => {
  it('reads the requested date and observes exclusive event end dates', async () => {
    const yesterday = await read('get_day', { dateIso: '2026-12-07' });
    expect(yesterday).toMatchObject({
      events: expect.arrayContaining([expect.objectContaining({ id: 'all-day' })]),
      tasks: [{ id: 'earlier', title: 'Earlier task', at: '12:00', completed: false, listId: 'بيت', priority: 'medium' }],
      prayers: expect.objectContaining({ fajr: expect.any(String) }),
      sunSessions: expect.arrayContaining([expect.objectContaining({ id: 'morning' })]),
      habits: [expect.objectContaining({ id: 'habit', completed: true })],
      water: { cupsDrunk: 2, targetCups: 3 },
      meds: [expect.objectContaining({ taken: ['08:00'] })],
    });
    expect(await read('get_day', { dateIso })).toMatchObject({
      events: [expect.objectContaining({ id: 'crosses-midnight' })],
      tasks: [{ id: 'scheduled', title: 'Scheduled task', at: '09:00', durationMin: 15, completed: true, listId: 'عام', priority: 'high' }],
    });
    expect(await read('get_day', { dateIso: '2026-02-30' })).toHaveProperty('error');
  });

  it('reads bounded water, medication and habit history from available logs', async () => {
    expect(await read('get_history', { metric: 'water', rangeDays: 1 })).toMatchObject({
      days: [{ dateIso, cupsDrunk: 1, targetCups: 3 }],
    });
    expect(await read('get_history', { metric: 'meds', rangeDays: 2 })).toMatchObject({
      days: [{ dateIso: '2026-12-07', taken: [{ id: 'med', doses: ['08:00'] }] }, { dateIso, taken: [] }],
    });
    expect(await read('get_history', { metric: 'habits', rangeDays: 2 })).toMatchObject({
      days: [{ dateIso: '2026-12-07', completed: ['habit'] }, { dateIso, completed: [] }],
    });
    expect(await read('get_history', { metric: 'water', rangeDays: 32 })).toHaveProperty('error');
  });

  it('reads full settings and own-property paths, and ranks saved and legacy memory matches', async () => {
    expect(await read('get_settings', {})).toEqual({ settings: payload.settingsSnapshot });
    expect(await read('get_settings', { path: 'appSettings.waterRemindersEnabled' })).toHaveProperty('value', true);
    expect(await read('get_settings', { path: 'appSettings.constructor' })).toHaveProperty('error');
    expect(await read('search_memory', { query: 'FASTING' })).toMatchObject({
      matches: [expect.objectContaining({ id: 'cloud' }), expect.objectContaining({ id: 'legacy' })],
    });
  });

  it('includes compact live weather, hydration and sync data', () => {
    expect(getLiveSnapshotObject(payload, { now, todayIso: dateIso })).toMatchObject({
      weather: { tempC: 21, uvIndex: 2, cloudCover: 14 },
      water: { cupsDrunk: 1, targetCups: 3, nextCup: '11:00' },
      sync: { status: 'revoked', lastSyncedAt: '2026-12-08T06:00:00Z', pendingQueueCount: 2 },
    });
  });
});
