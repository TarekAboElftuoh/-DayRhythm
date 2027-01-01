import { describe, expect, it, vi } from 'vitest';
import { buildExactAlarms, type BuildExactAlarmsInput } from '../../../app/buildExactAlarms';
import { buildAlarmHorizon } from '../../../app/exactAlarms/nextDayAlarms';
import { buildDayContext, eventBusyAround } from '../../rhythm/dayContext';
import { DEFAULT_LIFE_PROFILE } from '../../rhythm/constants';
import { CAIRO } from './fixtures.test-helpers';

vi.mock('../../trueClock', () => ({ trueNowMs: () => Date.parse('2027-01-10T08:00:00+02:00') }));

const profile = { ...DEFAULT_LIFE_PROFILE, fastingDays: [], workEnabled: false, currentTimeZone: 'Africa/Cairo', currentLat: CAIRO.lat, currentLng: CAIRO.lng };
/** A 04:00 flight on every one of the next seven days. */
const events = Array.from({ length: 7 }, (_, i) => `2027-01-${String(11 + i).padStart(2, '0')}`).map((iso) => ({
  id: iso, summary: 'flight', description: '', start: `${iso}T04:00:00+02:00`, end: `${iso}T05:00:00+02:00`,
  startDateTime: `${iso}T04:00:00+02:00`, endDateTime: `${iso}T05:00:00+02:00`,
}));

describe('early events move the wake alarm of every queued day', () => {
  it('days 2 to 7 wake for their own event, as tomorrow does', () => {
    const horizonInput = {
      todayCairoIso: '2027-01-10', activeTimeZone: 'Africa/Cairo', location: CAIRO, lifeProfile: profile,
      travelState: { active: false }, calendarEvents: events, allDayTasks: [], habits: [], medications: [], rolloverMode: 'none',
    } as unknown as Parameters<typeof buildAlarmHorizon>[0];
    const { tomorrow, laterAlarmDays } = buildAlarmHorizon(horizonInput);
    const live = buildDayContext({ iso: '2027-01-10', location: CAIRO, timeZone: 'Africa/Cairo', profile, ...eventBusyAround(events as never, '2027-01-10', 'Africa/Cairo') });
    const rings = buildExactAlarms({
      ...horizonInput, dailyRhythmPlan: live.plan, prayers: live.prayers, tomorrow, laterAlarmDays, quietMode: 'normal', quietUntilTs: null,
      sanctuaryOverrideUntilMs: 0, includePrayerAnchors: true, sunlightSettings: { enabled: false }, sunlightSessions: [],
      waterRemindersEnabled: false, targetCups: 8, liveBlocks: [], resolvedHabits: [], dayTasks: [],
    } as unknown as BuildExactAlarmsInput).filter((a) => /^wake_2027-01-1[1-7]$/.test(a.id));
    expect(rings.map((a) => new Date(a.triggerAtMs).toISOString().slice(11, 16))).toEqual(Array(7).fill('01:45'));
    const wakes = [tomorrow, ...laterAlarmDays].map((day) => [day.iso, day.plan.dayStartMin]);
    const own = [tomorrow, ...laterAlarmDays].map((day) => [day.iso, buildDayContext({
      iso: day.iso, location: CAIRO, timeZone: 'Africa/Cairo', profile, ...eventBusyAround(events as never, day.iso, 'Africa/Cairo'),
    }).plan.dayStartMin]);
    expect(wakes).toEqual(own);
    expect(wakes.map(([, min]) => min)).toEqual(Array(7).fill(225));
  });
});
