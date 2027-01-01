/** Failing-first tests for Track 2 Medications: Decisions #8, #10, and open med bugs. */
import { describe, expect, it } from 'vitest';
import { resolveMedicationDosesForDay } from '../../rhythm/medicationSchedule';
import { selectNextDoses, weekCells } from '../../rhythm/medCardSelectors';
import { buildMedDayContext, skippedDoseKeys } from '../../rhythm/medDayContext';
import { buildSystemBackgroundBlocks } from '../../rhythm/timelineSystemBlocks';
import { lastNightDose } from '../../../hooks/medications/planDose';
import { computeMedAdherenceSummary } from '../../../components/dashboard/useMedicationsSummary';
import { adherence14 } from '../../../components/medications/adherence14';
import { deriveWidgetNextDose } from '../../../app/widgetSnapshotHealth';
import { collectProposalFragments } from '../../../ai/registry';
import { dayOf } from '../simulation/fixtures.test-helpers';
import type { MedicationItem } from '../../../types/dayrhythm';

const TZ = 'Africa/Cairo';
const mkMed = (patch: Partial<MedicationItem> = {}): MedicationItem => ({
  id: 'm1',
  name: 'دواء',
  time24: '08:00',
  times24: ['08:00', '16:00'],
  doseNote: '',
  takenDateKey: '',
  calendarEventId: '',
  ...patch,
});

describe('Decision #8: late dose shifts next dose only when gap < minimumDoseIntervalMinutes', () => {
  const dateIso = '2026-04-10';
  const baseOpts = { dateIso, timeZone: TZ, isFastingToday: false, fajrMin: 260, maghribMin: 1100 };

  it('shifts 16:00 to 19:00 when 08:00 is taken late at 11:00 with 8h (480m) min interval', () => {
    const takenAtMs = Date.parse('2026-04-10T11:00:00+02:00');
    const med = mkMed({
      minimumDoseIntervalMinutes: 480,
      doseLog: { [dateIso]: ['08:00'] },
      doseLedger: { [`${dateIso}|08:00`]: { dateKey: dateIso, doseKey: '08:00', takenAtMs } },
    });
    const resolved = resolveMedicationDosesForDay(med, baseOpts);
    const second = resolved.doses.find((d) => d.originalTime24 === '16:00');
    expect(second?.effectiveTime24).toBe('19:00');
    expect(second?.effectiveMin).toBe(19 * 60);
  });

  it('keeps fixed 16:00 schedule when late take still leaves >= min interval', () => {
    const takenAtMs = Date.parse('2026-04-10T09:30:00+02:00');
    const med = mkMed({
      minimumDoseIntervalMinutes: 360, // 6h -> 15:30 <= 16:00
      doseLog: { [dateIso]: ['08:00'] },
      doseLedger: { [`${dateIso}|08:00`]: { dateKey: dateIso, doseKey: '08:00', takenAtMs } },
    });
    const resolved = resolveMedicationDosesForDay(med, baseOpts);
    const second = resolved.doses.find((d) => d.originalTime24 === '16:00');
    expect(second?.effectiveTime24).toBe('16:00');
    expect(second?.effectiveMin).toBe(16 * 60);
  });
});

describe('Decision #10: post-midnight manual medication tick counts for yesterday until wake-up', () => {
  it('routes a manual tick at 01:30 (before wake-up) to yesterday when yesterday dose is untaken', () => {
    const { plan, prayers, profile } = dayOf('2026-04-11');
    const ctx = buildMedDayContext({ dateIso: '2026-04-11', prayers, plan, profile });
    const med = mkMed({ time24: '22:00', times24: ['22:00'], createdDate: '2026-04-01' });
    const hit = lastNightDose(med, '2026-04-11', 90, ctx, '22:00');
    expect(hit).toEqual({ dateIso: '2026-04-10', doseKey: '22:00' });
  });

  it('does not route to yesterday once wake-up time has passed', () => {
    const { plan, prayers, profile } = dayOf('2026-04-11');
    const ctx = buildMedDayContext({ dateIso: '2026-04-11', prayers, plan, profile });
    const med = mkMed({ time24: '22:00', times24: ['22:00'], createdDate: '2026-04-01' });
    const hit = lastNightDose(med, '2026-04-11', plan.dayStartMin + 10, ctx, '22:00');
    expect(hit).toBeUndefined();
  });
});

describe('Open med bugs: next-dose after midnight, first-day missed, timeline state, 48h cap', () => {
  it('preserves last night untaken 23:30 dose in selectNextDoses after midnight with yesterday dateIso', () => {
    const { plan, prayers, profile } = dayOf('2026-04-11');
    const medDay = buildMedDayContext({ dateIso: '2026-04-11', prayers, plan, profile });
    const med = mkMed({ time24: '23:30', times24: ['23:30'], createdDate: '2026-04-01' });
    const next = selectNextDoses([med], medDay, 30); // 00:30 (60 min overdue)
    expect(next).toHaveLength(1);
    expect(next[0]).toMatchObject({ id: 'm1', doseTime24: '23:30', dateIso: '2026-04-10' });
  });

  it('preserves last night untaken 23:30 dose in deriveWidgetNextDose with dateIso', () => {
    const { plan, prayers, profile } = dayOf('2026-04-11');
    const med = mkMed({ time24: '23:30', times24: ['23:30'], createdDate: '2026-04-01' });
    const nowMs = Date.parse('2026-04-11T00:30:00+02:00');
    const next = deriveWidgetNextDose({
      medications: [med], prayers, dailyRhythmPlan: plan, lifeProfile: profile,
      todayIso: '2026-04-11', timeZone: TZ, nowMs,
    });
    expect(next).toMatchObject({ medicationId: 'm1', doseTime24: '23:30', dateIso: '2026-04-10', taken: false });
  });

  it('does not count a dose scheduled before creation time as missed on day 1', () => {
    const createdDate = '2026-04-09';
    const med = mkMed({
      time24: '08:00',
      times24: ['08:00'],
      createdDate,
      createdMinute: 600, // created at 10:00 AM, after 08:00
    });
    const d1 = dayOf('2026-04-09');
    const d2 = dayOf('2026-04-10');
    const ctx1 = buildMedDayContext({ dateIso: '2026-04-09', prayers: d1.prayers, plan: d1.plan, profile: d1.profile });
    const ctx2 = buildMedDayContext({ dateIso: '2026-04-10', prayers: d2.prayers, plan: d2.plan, profile: d2.profile });
    expect(skippedDoseKeys(med, ctx1)).toContain('08:00');
    const summary = computeMedAdherenceSummary({
      medications: [med],
      last7CairoDays: [
        { dateIso: '2026-04-09', isToday: false, ctx: ctx1 },
        { dateIso: '2026-04-10', isToday: true, ctx: ctx2 },
      ],
      todayCairoIso: '2026-04-10',
    });
    expect(summary.missedPastSlots).toBe(0);
    expect(weekCells(med, '2026-04-10')[5].status).toBe('rest');
    const strip = adherence14([med], '2026-04-10');
    expect(strip.days[12].scheduled).toBe(0);
  });

  it('timelineSystemBlocks shows last night state for a post-midnight bedtime dose', () => {
    const { plan, prayers, profile } = dayOf('2026-04-11', { workEnabled: true, workStart24: '16:00', workEnd24: '00:30', workDays: [0, 1, 2, 3, 4, 5, 6] });
    const planWithLateBed = { ...plan, bedtimeMin: 50, previousBedtimeAbsMin: 1490 }; // 00:50
    const med = mkMed({
      time24: '23:00',
      times24: ['23:00'],
      doseAnchors: { '23:00': { ref: 'sleep', edge: 'before', offsetMin: 15 } },
      createdDate: '2026-04-01',
      doseLog: { '2026-04-10': ['23:00'] }, // taken last night, NOT taken tonight
    });
    const blocks = buildSystemBackgroundBlocks(prayers, planWithLateBed, [], [med], 6, [], { dateIso: '2026-04-11', profile });
    const medBlock = blocks.find((b) => b.med?.id === 'm1');
    expect(medBlock).toBeDefined();
    expect(medBlock!.startMin).toBeLessThan(120);
    expect(medBlock?.med?.doses[0]?.taken).toBe(true);
  });

  it('assistant accepts minimumDoseIntervalMinutes up to 48h (2880m) and drops > 2880', () => {
    const map = (minimumDoseIntervalMinutes: unknown) => collectProposalFragments(
      [{ name: 'propose_medication_actions', args: { medicationActions: [{ operation: 'update', name: 'x', minimumDoseIntervalMinutes }] } }],
      { fallbackDateIso: '2026-04-10' },
    ).medicationActions![0];
    expect(map(2880).minimumDoseIntervalMinutes).toBe(2880);
    expect(map(2881)).not.toHaveProperty('minimumDoseIntervalMinutes');
  });
});
