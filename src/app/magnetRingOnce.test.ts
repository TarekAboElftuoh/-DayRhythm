import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ISO, linked, plan, prayers, profile } from '../engines/rhythm/magnetFixtures.test-helpers';
import { buildHabitAlarms } from './exactAlarms/calendarHabitAlarms';
import type { BuildExactAlarmsInput } from './exactAlarms/types';

const memory = () => {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
};

beforeEach(() => vi.stubGlobal('localStorage', memory()));
afterEach(() => vi.unstubAllGlobals());

/** The batch Android and the cloud get at `nowMin`, with Dhuhr lasting `dhuhr` minutes ("after" = 720 + dhuhr). */
const alarmsAt = (nowMin: number, dhuhr: number) =>
  buildHabitAlarms(
    {
      habits: [linked('h', 'dhuhr', 'after')], todayCairoIso: ISO, prayers, dailyRhythmPlan: plan,
      lifeProfile: { ...profile, prayerDurations: { ...profile.prayerDurations!, dhuhr } },
      sunlightSessions: [], lowEnergyActive: false,
    } as unknown as BuildExactAlarmsInput,
    {
      nowMs: nowMin * 60_000, todayW: 2, snoozeMinutes: 5,
      msForMinuteToday: (m) => m * 60_000, isSilencedAt: () => false,
    }
  ).alarms;

describe('a moved magnet rings once a day', () => {
  it('follows a move made before it rang, under the same key', () => {
    const first = alarmsAt(600, 20);
    const moved = alarmsAt(700, 25);
    expect(moved[0].triggerAtMs).toBe(745 * 60_000);
    expect(moved[0].occurrenceKey).toBe(first[0].occurrenceKey);
  });

  it('is not scheduled again when it moves after ringing', () => {
    expect(alarmsAt(600, 20)).toHaveLength(1);
    expect(alarmsAt(742, 25)).toHaveLength(0);
    expect(alarmsAt(743, 30)).toHaveLength(0);
  });
});
