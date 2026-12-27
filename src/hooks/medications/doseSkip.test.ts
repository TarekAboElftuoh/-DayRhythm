import { describe, expect, it, vi } from 'vitest';
import { input } from '../../app/exactAlarmTestFixtures';
import { buildMedAlarms } from '../../app/exactAlarms/medWaterAlarms';
import { checkMedicationReminders } from '../../app/reminderCheckers/hydrationMedCheckers';
import type { UseRemindersEffectParams } from '../../app/reminderCheckers/types';
import { deriveWidgetNextDose } from '../../app/widgetSnapshotHealth';
import { getDateIsoInTimeZone } from '../../engines/prayerEngine';
import { buildMedDayContext, isDoseTakenOn } from '../../engines/rhythm/medDayContext';
import { collectUpNextItems } from '../../engines/rhythm/upNextCandidates';
import { sanitizeMedicationItem } from '../../firebase/medSanitizers';
import { applyDose } from './doseMath';
import { useMedicationDoseActions } from './doseActions';

vi.mock('react', async (original) => ({ ...await original<typeof import('react')>(),
  useCallback: (fn: unknown) => fn, useRef: (value: unknown) => ({ current: value }),
}));

const todayIso = getDateIsoInTimeZone('UTC');
const med = sanitizeMedicationItem({ id: 'm', name: 'دواء', times24: ['08:00', '08:30'], remainingDoses: 10 });
const dose = { todayIso, dateIso: todayIso, doseKey: '08:00', occurrenceKey: `med_m_${todayIso}_480` };
const skip = () => applyDose(med, { ...dose, action: 'skip' });

describe('Stop skips just the alarm’s dose and day', () => {
  it('resolves a late native Stop by its occurrence key and persists the skip', () => {
    const day = input({ todayCairoIso: todayIso });
    let medications = [med];
    const persistAndSyncMedications = vi.fn();
    const cleanup = vi.fn();
    const actions = useMedicationDoseActions({
      activeTimeZone: 'UTC', medications, persistAndSyncMedications, onMedicationConfirmedAlertCleanup: cleanup,
      getMedDayContext: (dateIso) => buildMedDayContext({ dateIso, prayers: day.prayers, plan: day.dailyRhythmPlan }),
      getEffectiveUid: () => '', clientIdRef: { current: 'test' }, showToast: vi.fn(), triggerHapticWaveform: vi.fn(),
      setMedications: (updater) => { medications = typeof updater === 'function' ? updater(medications) : updater; },
    });
    actions.handleToggleMedication('', undefined, { action: 'skip', dateIso: todayIso, occurrenceKey: dose.occurrenceKey });
    expect(persistAndSyncMedications).toHaveBeenCalledExactlyOnceWith(medications);
    expect(medications[0].skippedDoseLog).toEqual({ [todayIso]: ['08:00'] });
    expect(cleanup).toHaveBeenCalledExactlyOnceWith('m', '08:00', true, todayIso);
  });

  it('persists across sanitization, stays idempotent, and undoes without refunding stock', () => {
    const skipped = sanitizeMedicationItem(skip());
    expect(skipped.skippedDoseLog).toEqual({ [todayIso]: ['08:00'] });
    expect(isDoseTakenOn(skipped, todayIso, '08:00')).toBe(false);
    expect(skipped.remainingDoses).toBe(10);
    expect(applyDose(skipped, { ...dose, action: 'skip' })).toBe(skipped);
    expect(applyDose(skipped, { ...dose, action: 'undo' })).toMatchObject({ skippedDoseLog: {}, remainingDoses: 10 });
  });

  it('undoing a skip reopens a partially logged day and keeps the other dose taken', () => {
    const partial = applyDose(skip(), { ...dose, action: 'take', doseKey: '08:30', skippedKeys: ['08:00'] });
    expect(partial.takenDates).toEqual([todayIso]);
    const undone = applyDose(partial, { ...dose, action: 'undo', skippedKeys: ['08:00'] });
    expect(undone).toMatchObject({ takenDates: [], remainingDoses: 9 });
    expect(isDoseTakenOn(undone, todayIso, '08:30')).toBe(true);
  });

  it('drops the 00:00 candidate and leaves a future dose for the countdown', () => {
    const base = input({ todayCairoIso: todayIso });
    const doses = (medication: typeof med) => collectUpNextItems({
      ...base, blocks: [], nowMin: 500, medications: [medication],
    }).filter((item) => item.kind === 'dose').map((item) => Math.max(0, item.block.startMin - 500));
    expect(doses(med)).toEqual([0, 10]);
    expect(doses(skip())).toEqual([10]);
  });

  it('removes the exact alarm and the web follow-up while leaving the other dose and tomorrow intact', () => {
    const base = input({ todayCairoIso: todayIso, medications: [skip()] });
    const ctx = {
      nowMs: 0, todayW: 4, snoozeMinutes: 5, msForMinuteToday: (m: number) => m * 60_000, isSilencedAt: () => false,
    };
    expect(buildMedAlarms(base, ctx).map((a) => a.doseTime24)).toEqual(['08:30']);
    expect(buildMedAlarms({ ...base, todayCairoIso: '2099-01-01' }, ctx).map((a) => a.doseTime24)).toEqual(['08:00', '08:30']);
    const triggerTaskAlert = vi.fn();
    checkMedicationReminders({ ...base, triggerTaskAlert, firedReminderKeysRef: { current: new Set() },
    } as unknown as UseRemindersEffectParams, {
      todayIso, todayW: 4, canFireScheduled: (key) => key === `${dose.occurrenceKey}__followup`,
    });
    expect(triggerTaskAlert).not.toHaveBeenCalled();
  });

  it('excludes manually skipped doses from Android widget next-dose and lets active doses be taken', () => {
    const base = input({ todayCairoIso: todayIso });
    const skippedMed = applyDose(
      sanitizeMedicationItem({ id: 'w1', name: 'ضغط', times24: ['08:00', '20:00'], remainingDoses: 10 }),
      { todayIso, dateIso: todayIso, doseKey: '08:00', action: 'skip' },
    );
    const next = deriveWidgetNextDose({
      medications: [skippedMed],
      prayers: base.prayers,
      dailyRhythmPlan: base.dailyRhythmPlan,
      todayIso,
      timeZone: 'UTC',
    });
    expect(next).toMatchObject({ medicationId: 'w1', doseTime24: '20:00', remainingDoses: 1, taken: false });

    const untimedSkipped = applyDose(
      sanitizeMedicationItem({ id: 'w2', name: 'فيتامين', time24: '', times24: [], remainingDoses: 5 }),
      { todayIso, dateIso: todayIso, doseKey: 'day', action: 'skip' },
    );
    expect(deriveWidgetNextDose({
      medications: [untimedSkipped], prayers: base.prayers, dailyRhythmPlan: base.dailyRhythmPlan, todayIso, timeZone: 'UTC',
    })).toBeNull();

    let medications = [skippedMed];
    const showToast = vi.fn();
    const actions = useMedicationDoseActions({
      activeTimeZone: 'UTC', medications, persistAndSyncMedications: vi.fn(),
      onMedicationConfirmedAlertCleanup: vi.fn(),
      getMedDayContext: (dateIso) => buildMedDayContext({ dateIso, prayers: base.prayers, plan: base.dailyRhythmPlan }),
      getEffectiveUid: () => '', clientIdRef: { current: 'test' }, showToast, triggerHapticWaveform: vi.fn(),
      setMedications: (updater) => { medications = typeof updater === 'function' ? updater(medications) : updater; },
    });
    actions.handleToggleMedication('w1', '08:00', { ensureTaken: true, dateIso: todayIso });
    expect(showToast).toHaveBeenCalledWith('«ضغط» متخطاة اليوم', 'info');
    expect(isDoseTakenOn(medications[0], todayIso, '08:00')).toBe(false);

    actions.handleToggleMedication('w1', '20:00', { ensureTaken: true, dateIso: todayIso });
    expect(isDoseTakenOn(medications[0], todayIso, '20:00')).toBe(true);
  });
});
