import { describe, expect, it } from 'vitest';
import type { ScheduleBlock } from '../types/dayrhythm';
import { DEFAULT_LIFE_PROFILE } from '../engines/rhythm/constants';
import { buildMedDayContext } from '../engines/rhythm/medDayContext';
import { resolveMedicationDosesForDay } from '../engines/rhythm/medicationSchedule';
import { medOccurrenceKey } from '../engines/rhythm/nativeAlarms';
import { collectCapsuleCandidates } from './capsuleCandidates';

const TODAY = '2026-11-29';
const plan = { dayStartMin: 0, wakeMin: 0, todaySuhoorStartMin: null, suhoorStartMin: null, hydrationSlots: [] } as never;
const med = { id: 'm', name: 'Medicine', time24: '08:00', doseNote: '', takenDateKey: '', calendarEventId: '' };
const event = {
  id: 'event_9', startMin: 540, durationMin: 30, emojiPair: '📌', categoryAr: 'اجتماع', source: 'google_calendar',
} as ScheduleBlock;

const first = (isOccurrenceDismissed?: (k: string) => boolean) =>
  collectCapsuleCandidates({
    activeTimeZone: 'Africa/Cairo', nowSecOfDay: (8 * 60 + 5) * 60, todayCairoIso: TODAY,
    travelState: { active: false } as never, liveBlocks: [event], acknowledgedBlockIds: new Set(),
    sunlightSessions: [], lifeProfile: DEFAULT_LIFE_PROFILE, hydrationHistory: [], dailyRhythmPlan: plan,
    prayers: [], medications: [med], isOccurrenceDismissed,
  }).candidates[0];

describe('collectCapsuleCandidates dismissed dose', () => {
  it('leads with the dose until it is dismissed, then moves on', () => {
    expect(first()?.sourceKind).toBe('medication');
    const day = buildMedDayContext({ dateIso: TODAY, prayers: [], plan, profile: DEFAULT_LIFE_PROFILE });
    const key = medOccurrenceKey('m', resolveMedicationDosesForDay(med as never, day).doses[0], TODAY);
    expect(first((k) => k === key)?.sourceKind).not.toBe('medication');
  });
});
