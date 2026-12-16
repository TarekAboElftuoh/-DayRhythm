import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LIFE_PROFILE } from '../engines/rhythm/constants';
import { setActiveTimeZone } from '../engines/prayer/activeTimeZone';
import { buildChatSystemInstruction } from '../services/gemini/chatPromptBuilder';
import { getActiveTodayIso } from '../services/gemini/cacheAndTime';
import { extractPendingProposalFromFunctionCalls } from '../services/geminiSanitizer/proposalExtractor';
import { todayStamp } from './completedStore';

// Instants where Cairo (UTC+2) is on a different date than the zone under test.
const CASES = [
  { zone: 'America/New_York', at: '2026-12-15T23:30:00Z', date: '2026-12-15' },
  { zone: 'Asia/Tokyo', at: '2026-12-15T15:30:00Z', date: '2026-12-16' },
  { zone: 'Australia/Sydney', at: '2026-12-15T15:30:00Z', date: '2026-12-16' },
];

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); });
afterEach(() => { vi.useRealTimers(); setActiveTimeZone(undefined); });

describe.each(CASES)('date keys in $zone', ({ zone, at, date }) => {
  beforeEach(() => { vi.setSystemTime(new Date(at)); setActiveTimeZone(zone); });

  it('completed ticks and the Gemini helper use the local day', () => {
    expect(todayStamp()).toBe(date);
    expect(getActiveTodayIso()).toBe(date);
  });

  it('the chat prompt states the local date', () => {
    const { systemInstruction } = buildChatSystemInstruction({ message: 'مرحبا' }, { lean: true });
    expect(systemInstruction).toContain(`التاريخ: ${date}`);
  });

  it('a proposed event without a date lands on the local day', () => {
    const proposal = extractPendingProposalFromFunctionCalls([
      { name: 'propose_calendar_actions', args: { actions: [{ operation: 'create', title: 'قراءة', startTime24: '14:00', durationMinutes: 30 }] } },
    ]);
    expect(JSON.stringify(proposal)).toContain(date);
  });
});

it('falls back to the device zone, never Cairo', () => {
  const device = vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions')
    .mockReturnValue({ timeZone: 'America/Lima' } as Intl.ResolvedDateTimeFormatOptions);
  vi.setSystemTime(new Date('2026-12-15T23:30:00Z')); // already 16 Dec in Cairo
  expect(todayStamp()).toBe('2026-12-15');
  device.mockRestore();
});

it('the chat prompt takes the payload zone over the app zone', () => {
  vi.setSystemTime(new Date('2026-12-15T15:30:00Z'));
  setActiveTimeZone('America/New_York');
  const { systemInstruction } = buildChatSystemInstruction(
    { message: 'مرحبا', settingsSnapshot: { lifeProfile: { ...DEFAULT_LIFE_PROFILE, currentTimeZone: 'Asia/Tokyo' } } },
    { lean: true }
  );
  expect(systemInstruction).toContain('التاريخ: 2026-12-16');
});
