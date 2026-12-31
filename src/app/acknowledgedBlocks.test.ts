/** Audit P1-4: a closed or finished item is hidden for that day only, and a moved event rings again. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { acknowledgeClosedCard, createAcknowledgedSet, isAcknowledged } from '../utils/acknowledgedBlocks';
import { findNextScheduleBlock } from './capsuleCandidates';
import { setActiveTimeZone } from '../engines/prayer/activeTimeZone';
import { DEFAULT_LIFE_PROFILE } from '../engines/rhythm/constants';
import type { ScheduleBlock } from '../types/dayrhythm';

beforeEach(() => {
  setActiveTimeZone('Africa/Cairo');
  vi.useFakeTimers({ now: Date.parse('2026-12-30T19:00:00Z') });
});
afterEach(() => vi.useRealTimers());

it('forgets yesterday’s items once the day changes', () => {
  const ack = createAcknowledgedSet();
  ack.add('prayer_fajr');
  expect(ack.has('prayer_fajr')).toBe(true);
  vi.setSystemTime(Date.parse('2026-12-31T06:00:00Z'));
  expect(ack.has('prayer_fajr')).toBe(false);
});

it('lets a closed event come back when it moves to another time', () => {
  const ack = createAcknowledgedSet();
  const id = 'gcal_primary_e1';
  acknowledgeClosedCard(ack, id, `${id}_2026-12-30_600`);
  expect(isAcknowledged(ack, id, 600)).toBe(true);
  expect(isAcknowledged(ack, id, 900)).toBe(false);
  const block = { id, startMin: 1320, durationMin: 30, source: 'google_calendar', categoryAr: 'اجتماع', emojiPair: '📅' } as ScheduleBlock;
  const next = findNextScheduleBlock({
    liveBlocks: [block], nowSecOfDay: 0, calmDay: false, acknowledgedBlockIds: ack, sunlightSessions: [],
    prayers: [], lifeProfile: DEFAULT_LIFE_PROFILE, todayCairoIso: '2026-12-30',
  });
  expect(next?.id).toBe(id);
  ack.add(id); // finished: hidden whatever its time
  expect(isAcknowledged(ack, id, 900)).toBe(true);
});

it('keeps a closed prayer card closed though its alarm minute differs from the block', () => {
  const ack = createAcknowledgedSet();
  acknowledgeClosedCard(ack, 'prayer_asr', 'prayer_asr_2026-12-30_890');
  expect(isAcknowledged(ack, 'prayer_asr', 900)).toBe(true);
});
