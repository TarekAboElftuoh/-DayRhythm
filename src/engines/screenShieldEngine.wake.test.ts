import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildScreenShieldSyncPayload, getActiveScreenShieldState } from './screenShieldEngine';
import { zonedMinuteToEpochMs } from './rhythm/zonedAlarmTime';
import { latestWakeAckMs } from '../hooks/screenShieldWakeAck';

const tz = 'Africa/Cairo';
const at = (iso: string, h: number, m = 0) => zonedMinuteToEpochMs(iso, h * 60 + m, tz);
const prefs = { enabled: true, pcGrayscale: false, snoozeUntilEpochMs: 0 };
/** Today's axis: last night 23:00 to Suhoor 03:30, tonight 23:00 to 06:00. */
const nights = [[-60, 210], [1380, 1800]] as const;

const stageAt = (nowMs: number, wake = 210, awakeAtMs?: number) => {
  const own = [[-60, wake], nights[1]] as const;
  const payload = buildScreenShieldSyncPayload(prefs, {
    bedtimeMin: 1380, wakeMin: wake, timeZone: tz, nowMs, nights: own, awakeAtMs,
  });
  return getActiveScreenShieldState(payload, nowMs).activeStage;
};

describe('screen shield across one night', () => {
  const day = '2027-01-10';
  it('dims before bed and through the night', () => {
    expect(stageAt(at('2027-01-09', 20, 30), 210)).toBe(1);
    expect(stageAt(at(day, 1), 210)).toBe(3);
  });
  it('is off from Suhoor on, and in the awake morning', () => {
    expect(stageAt(at(day, 3, 30))).toBe(0);
    expect(stageAt(at(day, 4))).toBe(0);
    expect(stageAt(at(day, 9))).toBe(0);
  });
  it('stays off once the wake alarm was answered, even if the plan moves the wake later', () => {
    expect(stageAt(at(day, 4), 420)).toBe(3);
    expect(stageAt(at(day, 4), 420, at(day, 3, 30))).toBe(0);
  });
  it('still dims the coming night after this morning was answered', () => {
    expect(stageAt(at(day, 21), 210, at(day, 3, 30))).toBe(1);
    expect(stageAt(at(day, 23, 30), 210, at(day, 3, 30))).toBe(3);
  });
});

describe('latestWakeAckMs', () => {
  const store = new Map<string, string>();
  const session = new Map<string, string>();
  const area = (m: Map<string, string>) => ({ getItem: (k: string) => m.get(k) ?? null });
  const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
  beforeEach(() => {
    Object.defineProperty(globalThis, 'window', {
      value: { localStorage: area(store), sessionStorage: area(session) }, configurable: true,
    });
  });
  afterEach(() => {
    store.clear(); session.clear();
    if (original) Object.defineProperty(globalThis, 'window', original);
    else Reflect.deleteProperty(globalThis, 'window');
  });
  const now = at('2027-01-10', 5);

  it('reads answered and rung wake or Suhoor alarms, newest first', () => {
    store.set('dismissedKeys', JSON.stringify(['wake_2027-01-09_360', 'suhoor_2027-01-10_210', 'sleep_2027-01-10_60']));
    expect(latestWakeAckMs(tz, now)).toBe(at('2027-01-10', 3, 30));
    session.set('firedKeys', JSON.stringify(['wake_2027-01-10_240']));
    expect(latestWakeAckMs(tz, now)).toBe(at('2027-01-10', 4));
  });
  it('ignores the daytime core wake, other alarms and a time still ahead', () => {
    store.set('dismissedKeys', JSON.stringify(['wake_core_2027-01-10_200', 'wake_2027-01-10_900', 'habit_2027-01-10_100']));
    expect(latestWakeAckMs(tz, now)).toBeUndefined();
  });
});
