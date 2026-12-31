/** Small wires that carry a right answer to the wrong place: zones, date buttons, the live snapshot, sun in queued days. */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../../ai/snapshotSlices';
import { getLiveSnapshotObject } from '../../../ai/liveSnapshot';
import { buildAlarmHorizon } from '../../../app/exactAlarms/nextDayAlarms';
import { sanitizeLifeProfile, sanitizeTravelState } from '../../../app/sanitizers';
import { useQuickDates } from '../../../components/tasks/sheet/useQuickDates';
import type { ChatRequestPayload } from '../../../services/gemini/config';
import { DEFAULT_SUNLIGHT_SETTINGS, type TravelState } from '../../../types/dayrhythm';
import { resolveTargetDaySchedule } from '../../rhythm/occupiedSchedule';
import { liveDay } from './live.test-helpers';
import { CITIES, eventOn } from './world.test-helpers';

const { cairo, newYork } = CITIES;
const TZ = cairo.timeZone!;
const profile = sanitizeLifeProfile({ currentTimeZone: TZ, currentLat: cairo.lat, currentLng: cairo.lng, currentCityName: 'القاهرة' });
afterEach(() => { vi.useRealTimers(); });

describe('wiring', () => {
  it('the day after a trip shows its meeting on the home clock', () => {
    const travelState = sanitizeTravelState({ active: true, location: newYork, returnDate: '2026-07-12' } as Partial<TravelState>);
    const today = { prayers: [], plan: liveDay({ iso: '2026-07-11', location: newYork, timeZone: newYork.timeZone!, profile }).plan, placedBlocks: [], lockedBlocks: [] };
    const day = resolveTargetDaySchedule({
      targetDateIso: '2026-07-12', todayIso: '2026-07-11', today,
      future: { timeZone: newYork.timeZone!, profile, travelState, calendarEvents: [eventOn('2026-07-12', TZ, 'm', 600, 45)] },
    });
    expect(day.placedBlocks.map((p) => p.startMin)).toEqual([600]);
  });

  it('the date buttons say tomorrow, also when the clock changes tonight', () => {
    const Probe = ({ today }: { today: string }) => createElement('i', null, useQuickDates(today).join('|'));
    for (const [now, today, next] of [['2026-10-28T22:30:00Z', '2026-10-29', '2026-10-30'], ['2026-04-23T21:30:00Z', '2026-04-23', '2026-04-24']]) {
      vi.useFakeTimers({ now: Date.parse(now) });
      expect(renderToStaticMarkup(createElement(Probe, { today }))).toContain(`|${today}|${next}|`);
      vi.useRealTimers();
    }
  });

  it('the assistant snapshot knows Ramadan, a manual fast and the trip city', () => {
    const iso = '2026-03-03';
    const snapshot = (fastingOverride: 'auto' | 'normal') => {
      const { plan, prayers } = liveDay({ iso, location: newYork, timeZone: newYork.timeZone!, profile, fastingOverride });
      return getLiveSnapshotObject({
        message: '', settingsSnapshot: { lifeProfile: profile, travelState: { active: true } },
        localReadState: { day: { dateIso: iso, timeZone: newYork.timeZone, location: newYork, plan, prayers } },
      } as unknown as ChatRequestPayload, { now: new Date('2026-03-03T15:00:00Z'), todayIso: iso });
    };
    expect(snapshot('auto')).toMatchObject({ fasting: { today: true }, location: { city: newYork.nameAr }, time: { now: '10:00' } });
    expect(snapshot('normal')).toMatchObject({ fasting: { today: false } });
  });

  it('queued days leave room for the sun sessions the live day has', () => {
    const summer = sanitizeLifeProfile({ ...profile, workEnabled: false });
    const sunSettings = { ...DEFAULT_SUNLIGHT_SETTINGS, enabled: true };
    let moved = 0;
    for (let day = 10; day < 28; day++) {
      const iso = `2026-06-${day}`;
      const facts = (p: ReturnType<typeof liveDay>['plan']) => [p.qailulahStartMin, p.postFajrStartMin, p.hydrationSlots.map((s) => s.timeMinutes)];
      const at = (sun?: typeof sunSettings) => liveDay({ iso, location: cairo, timeZone: TZ, profile: summer, sunSettings: sun }).plan;
      const { tomorrow } = buildAlarmHorizon({
        todayCairoIso: `2026-06-${day - 1}`.replace(/-(\d)$/, '-0$1'), location: cairo, activeTimeZone: TZ, lifeProfile: summer,
        travelState: sanitizeTravelState({}), sunlightSettings: sunSettings,
      });
      expect(facts(tomorrow.plan), iso).toEqual(facts(at(sunSettings)));
      if (JSON.stringify(facts(at(sunSettings))) !== JSON.stringify(facts(at()))) moved += 1;
    }
    expect(moved).toBeGreaterThan(0);
  });
});
