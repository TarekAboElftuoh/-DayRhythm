import { describe, it, expect } from 'vitest';
import type { GeoLocation, SunlightSessionId, TravelState } from '../../types/dayrhythm';
import { DEFAULT_SUNLIGHT_SETTINGS } from '../../types/dayrhythm';
import { buildSunlightAlarms } from '../../app/exactAlarms/prayerSunAlarms';
import type { AlarmBuildCtx, BuildExactAlarmsInput } from '../../app/exactAlarms/types';
import { DEFAULT_TRAVEL_STATE } from '../../utils/schemaMigration';
import { DEFAULT_LIFE_PROFILE } from '../rhythm/constants';
import { buildTomorrowTimeline, type BuildTomorrowTimelineInput } from '../rhythm/tomorrowTimeline';
import type { ComputedSunlightSession } from '../sunlightEngine';
import { buildSunlightTimelineBlocks, sunlightLockedBlocks, type SunDayGate } from './sunlightTimelineBlocks';

const DAY = '2026-12-03';
const TOMORROW = '2026-12-04';
const OPEN: SunDayGate = { enabled: true, deferredByTravel: false, quietDay: false };

const session = (id: SunlightSessionId, startMinutes: number, patch: Partial<ComputedSunlightSession> = {}) =>
  ({
    id, enabled: true, isCloudBlocked: false, labelAr: id, emoji: '☀️', descAr: 'وصف',
    startMinutes, endMinutes: startMinutes + 15, durationMinutes: 15, ...patch,
  }) as ComputedSunlightSession;
const day = [session('morning', 400), session('noon', 720), session('evening', 990)];
const cardIds = (sessions: ComputedSunlightSession[], gate: SunDayGate = OPEN) =>
  buildSunlightTimelineBlocks(sessions, gate, DAY).map((b) => b.id);

describe('sunlight timeline cards', () => {
  it.each([
    ['master switch off', { ...OPEN, enabled: false }],
    ['travel', { ...OPEN, deferredByTravel: true }],
    ['Quiet Day', { ...OPEN, quietDay: true }],
  ])('shows nothing: %s', (_name, gate) => {
    expect(cardIds(day, gate)).toEqual([]);
  });

  it('shows enabled sessions through cloud cover', () => {
    const list = [session('morning', 400, { enabled: false }), session('noon', 720, { isCloudBlocked: true }), day[2]];
    expect(cardIds(list)).toEqual(['sunlight_noon', 'sunlight_evening']);
  });

  it('keeps a 5-minute session at 5 minutes', () => {
    const blocks = buildSunlightTimelineBlocks([session('morning', 400, { durationMinutes: 5 })], OPEN, DAY);
    expect(sunlightLockedBlocks(blocks)[0]).toMatchObject({ startMin: 400, endMin: 405, durationMin: 5, isLocked: true });
  });

  it('never duplicates a card', () => {
    const blocks = buildSunlightTimelineBlocks(day, OPEN, DAY);
    expect(sunlightLockedBlocks([...blocks, ...blocks]).map((b) => b.id)).toEqual(cardIds(day));
  });

  it.each([
    ['open day', false, false],
    ['travel', true, false],
    ['Quiet Day', false, true],
  ])('matches today alarms: %s', (_name, deferredByTravel, quietDay) => {
    const sessions = [day[0], session('noon', 720, { isCloudBlocked: true }), day[2]];
    const input = {
      todayCairoIso: DAY, sunlightSettings: { enabled: true }, sunlightSessions: sessions, lowEnergyActive: quietDay,
    } as unknown as BuildExactAlarmsInput;
    const ctx = {
      nowMs: 0, snoozeMinutes: 5, msForMinuteToday: (m: number) => m * 60_000, isSilencedAt: () => false,
    } as unknown as AlarmBuildCtx;
    const alarms = buildSunlightAlarms(input, ctx, deferredByTravel);
    const alarmIds = alarms
      .filter((a) => a.id.startsWith('sunlight_end_'))
      .map((a) => `sunlight_${a.id.split('_').pop()}`);
    expect(alarmIds).toEqual(cardIds(sessions, { enabled: true, deferredByTravel, quietDay }));
    if (!deferredByTravel && !quietDay) {
      expect(alarms.filter((alarm) => alarm.id.endsWith('_noon'))).toMatchObject([
        { kind: 'event', soundFamily: 'noon_sun', occurrenceKey: `sunlight_start_noon_${DAY}_0` },
        { kind: 'event', soundFamily: 'sunlight_end', occurrenceKey: `sunlight_end_noon_${DAY}_0` },
      ]);
    }
  });
});

describe('sunlight cards in the Tomorrow view', () => {
  const location: GeoLocation = { id: 'cairo', nameAr: 'القاهرة', nameEn: 'Cairo', lat: 30.0444, lng: 31.2357, tzOffsetHours: 2, timeZone: 'Africa/Cairo' };
  const sunCards = (patch: Partial<BuildTomorrowTimelineInput> = {}) =>
    buildTomorrowTimeline({
      tomorrowIso: TOMORROW, location, timeZone: 'Africa/Cairo',
      profile: { ...DEFAULT_LIFE_PROFILE, workEnabled: false, fastingDays: [] },
      sunSettings: DEFAULT_SUNLIGHT_SETTINGS, ...patch,
    }).model.lockedBlocks.filter((b) => b.id.startsWith('sunlight_'));

  it('has the three planned sessions', () => {
    expect(sunCards().map((b) => b.id)).toEqual(['sunlight_morning', 'sunlight_noon', 'sunlight_evening']);
  });

  it('hides them while travel pauses sunlight or on a Quiet Day', () => {
    const travelState: TravelState = { ...DEFAULT_TRAVEL_STATE, active: true, returnDate: '2026-12-06', deferredCategories: ['sunlight'] };
    expect(sunCards({ travelState })).toEqual([]);
    expect(sunCards({ profile: { ...DEFAULT_LIFE_PROFILE, lowEnergyDateKey: TOMORROW } })).toEqual([]);
  });
});
