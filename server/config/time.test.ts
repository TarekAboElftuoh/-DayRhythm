import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildChatSystemInstruction } from '../routes/geminiChatHelpers';
import {
  computeEventRange, formatServerIsoTo12h, getNowTime12, getTodayIso, payloadTimeZone, safeTimeZone,
} from './time';

// 15:30Z / 23:30Z: instants where Cairo's date differs from the zone under test.
const CASES = [
  { zone: 'America/New_York', at: '2026-12-15T23:30:00Z', date: '2026-12-15', offset: '-05:00' },
  { zone: 'Asia/Tokyo', at: '2026-12-15T15:30:00Z', date: '2026-12-16', offset: '+09:00' },
  { zone: 'Australia/Sydney', at: '2026-12-15T15:30:00Z', date: '2026-12-16', offset: '+11:00' },
];

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); });
afterEach(() => { vi.useRealTimers(); });

describe.each(CASES)('server dates in $zone', ({ zone, at, date, offset }) => {
  beforeEach(() => { vi.setSystemTime(new Date(at)); });

  it('uses the client calendar date and offset', () => {
    expect(getTodayIso(zone)).toBe(date);
    expect(computeEventRange(zone, undefined, '14:00', 30)).toEqual({
      startDateTime: `${date}T14:00:00${offset}`,
      endDateTime: `${date}T14:30:00${offset}`,
    });
  });

  it('puts the client date in the chat prompt', () => {
    const { systemInstruction } = buildChatSystemInstruction({ message: 'مرحبا', timeZone: zone }, { lean: true });
    expect(systemInstruction).toContain(`التاريخ: ${date}`);
  });
});

describe('missing or invalid zone', () => {
  it.each([undefined, '', 'Mars/Olympus', '+02:00', 42])('%s becomes UTC, never Cairo', (value) => {
    expect(safeTimeZone(value)).toBe('UTC');
  });

  it('computes in UTC', () => {
    vi.setSystemTime(new Date('2026-12-15T23:30:00Z'));
    const zone = safeTimeZone('Mars/Olympus');
    expect(getTodayIso(zone)).toBe('2026-12-15');
    expect(getNowTime12(zone)).toBe('11:30 م');
    expect(computeEventRange(zone, '2026-12-20', '09:00', 60).startDateTime).toBe('2026-12-20T09:00:00+00:00');
    expect(formatServerIsoTo12h('2026-12-15T23:30:00Z', zone)).toBe('2026-12-15 11:30 م');
  });
});

it('picks the header-filled zone, then the trip, then the profile', () => {
  const settingsSnapshot = {
    lifeProfile: { currentTimeZone: 'Asia/Tokyo' },
    travelState: { active: true, location: { timeZone: 'Europe/London' } },
  };
  expect(payloadTimeZone({ timeZone: 'Australia/Sydney', settingsSnapshot })).toBe('Australia/Sydney');
  expect(payloadTimeZone({ settingsSnapshot })).toBe('Europe/London');
  expect(payloadTimeZone({ settingsSnapshot: { lifeProfile: settingsSnapshot.lifeProfile } })).toBe('Asia/Tokyo');
});

it('keeps the offset right across a DST change', () => {
  // New York springs forward at 2026-03-08 02:00.
  expect(computeEventRange('America/New_York', '2026-03-08', '09:00', 30).startDateTime).toBe('2026-03-08T09:00:00-04:00');
  expect(computeEventRange('America/New_York', '2026-03-08', '01:00', 30).startDateTime).toBe('2026-03-08T01:00:00-05:00');
});
