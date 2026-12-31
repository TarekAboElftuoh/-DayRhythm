/** Editing a medication mid-course: no second ring, no lost dose, no rewritten history, clear warnings. */
import { describe, expect, it, vi } from 'vitest';
import type { SetStateAction } from 'react';
import { applyDose, isDayComplete, pickDoseKey, toggleDay } from '../../../hooks/medications/doseMath';
import { carryTodayDoses } from '../../../hooks/medications/doseKeyCarry';
import { useMedicationProposalExecutor } from '../../../hooks/medications/proposalHandler';
import { mergeMedDoses } from '../../../hooks/medications/doseMerge';
import { adherence14 } from '../../../components/medications/adherence14';
import { validateAndNormalizeSettingsPatch } from '../../../utils/settingsPatchValidator';
import { doseEntriesOn, isDoseTakenOn } from '../../rhythm/medDayContext';
import { resolveMedicationDosesForDay } from '../../rhythm/medicationSchedule';
import { closeDosePairs, hasConsecutiveDays } from '../../rhythm/doseSpacing';
import { safeDoseTimeAr } from '../../rhythm/safeDoseTime';
import { DEFAULT_LIFE_PROFILE } from '../../rhythm/constants';
import { getDateIsoInTimeZone } from '../../prayerEngine';
import { addDaysIso } from '../../hydration/hydrationDays';
import type { MedicationActionProposal, MedicationItem } from '../../../types/dayrhythm';

vi.mock('react', async (orig) => ({ ...(await orig<object>()), useCallback: (fn: unknown) => fn }));
vi.mock('../../../services/cloudStateService', () => ({ dismissActiveAlarmInCloud: vi.fn() }));

const TODAY = '2026-04-20';
const TZ = 'Africa/Cairo';
const med = (times24: string[], patch: Partial<MedicationItem> = {}) => ({
  id: 'm', name: 'دواء', time24: times24[0], times24, remainingDoses: 60, totalDoses: 60, takenDates: [], doseNote: '',
  takenDateKey: '', calendarEventId: '', ...patch,
}) as MedicationItem;
const take = (m: MedicationItem, dateIso: string, doseKey: string, todayIso = dateIso) =>
  applyDose(m, { dateIso, todayIso, doseKey, action: 'take', takenAtMs: Date.parse(`${dateIso}T10:00:00Z`) });
const retime = (m: MedicationItem, times24: string[]) => ({ ...m, time24: times24[0], times24 });

function executor(list: MedicationItem[]) {
  const showToast = vi.fn();
  const run = useMedicationProposalExecutor({
    activeTimeZone: TZ, showToast, persistAndSyncMedications: vi.fn(), getEffectiveUid: () => '',
    clientIdRef: { current: 'c' }, onMedicationConfirmedAlertCleanup: vi.fn(),
    setMedications: (u: SetStateAction<MedicationItem[]>) => { list = typeof u === 'function' ? u(list) : u; },
  });
  return { showToast, run: (act: Partial<MedicationActionProposal>) => run([{ operation: 'update', name: 'دواء', ...act } as MedicationActionProposal]), list: () => list };
}

describe('changing dose times', () => {
  it('keeps six finished days finished and a second tap never charges again', () => {
    let m = med(['08:00', '20:00']);
    for (let i = 6; i >= 1; i--) for (const k of ['08:00', '20:00']) m = take(m, addDaysIso(TODAY, -i), k);
    m = take(m, TODAY, '08:00');
    const edited = carryTodayDoses(m, retime(m, ['20:00', '09:00', '14:00']), TODAY);
    for (let i = 6; i >= 1; i--) expect(isDayComplete(edited, addDaysIso(TODAY, -i)), `${i}`).toBe(true);
    expect(isDayComplete(edited, TODAY)).toBe(false);
    const cleared = toggleDay(edited, { dateIso: addDaysIso(TODAY, -1), todayIso: TODAY });
    expect(cleared.remainingDoses).toBe(edited.remainingDoses! + 2);
    expect(isDayComplete(cleared, addDaysIso(TODAY, -1))).toBe(false);
  });

  it.each([
    [['08:00', '20:00'], ['20:00', '09:00'], '08:00', '09:00'],
    [['08:00', '20:00'], ['09:00', '21:00'], '08:00', '09:00'],
    [['08:00'], ['09:00', '21:00'], '08:00', '09:00'],
    [['08:00', '14:00', '20:00'], ['08:00', '19:00'], '20:00', '19:00'],
  ])('%j -> %j: the dose taken today does not ring again', (from, to, taken, moved) => {
    const m = take(med(from), TODAY, taken);
    const e = carryTodayDoses(m, retime(m, to), TODAY);
    expect(isDoseTakenOn(e, TODAY, moved)).toBe(true);
    expect(doseEntriesOn(e, TODAY)).toEqual([moved]);
    expect(e.remainingDoses).toBe(m.remainingDoses);
    expect(to.filter((k) => k !== moved).some((k) => isDoseTakenOn(e, TODAY, k))).toBe(false);
    // An older copy from another device must not undo it.
    expect(isDoseTakenOn(mergeMedDoses(e, m, TODAY), TODAY, moved)).toBe(true);
    const back = applyDose(e, { dateIso: TODAY, todayIso: TODAY, doseKey: moved, action: 'undo' });
    expect(back.remainingDoses).toBe(60);
  });

  it.each([
    [['08:00', '14:00'], ['14:00', '20:00'], '08:00', '20:00'],
    [['08:00', '14:00', '20:00'], ['08:00', '19:00'], '14:00', '19:00'],
    [['06:00', '12:00', '18:00'], ['12:00', '18:00', '23:00'], '06:00', '23:00'],
  ])('%j -> %j: a dose still due tonight is never silenced', (from, to, taken, due) => {
    const m = take(med(from), TODAY, taken);
    const e = carryTodayDoses(m, retime(m, to), TODAY);
    expect(isDoseTakenOn(e, TODAY, due)).toBe(false);
    expect(isDayComplete(e, TODAY)).toBe(false);
  });

  it('adding a dose to a finished day asks only for the new one; an untouched schedule is returned as is', () => {
    const m = take(med(['08:00']), TODAY, '08:00');
    expect(isDayComplete(m, TODAY)).toBe(true);
    const e = carryTodayDoses(m, retime(m, ['08:00', '20:00']), TODAY);
    expect(isDayComplete(e, TODAY)).toBe(false);
    expect(isDayComplete(take(e, TODAY, '20:00'), TODAY)).toBe(true);
    const same = { ...m, doseNote: 'x' };
    expect(carryTodayDoses(m, same, TODAY)).toBe(same);
  });

  it('skip then take and take then skip agree that the day is finished', () => {
    const skip = (m: MedicationItem) => applyDose(m, { dateIso: TODAY, todayIso: TODAY, doseKey: '20:00', action: 'skip' });
    const a = skip(take(med(['08:00', '20:00']), TODAY, '08:00'));
    const b = take(skip(med(['08:00', '20:00'])), TODAY, '08:00');
    expect(a.takenDates).toEqual([TODAY]);
    expect(skip(skip(med(['20:00', '08:00']))).takenDates).toEqual([]);
    expect(isDayComplete(a, TODAY, ['20:00'])).toBe(isDayComplete(b, TODAY, ['20:00']));
  });
});

describe('assistant medication edits', () => {
  it('one time never deletes the other doses, and the interval survives an add', async () => {
    const e = executor([med(['08:00', '14:00', '20:00'])]);
    await e.run({ time24: '09:00' });
    expect(e.list()[0].times24).toEqual(['08:00', '14:00', '20:00']);
    expect(e.showToast).toHaveBeenCalledWith(expect.stringContaining('اذكر كل المواعيد'), 'error');
    await e.run({ operation: 'add', name: 'جديد', times24: ['08:00', '16:00'], minimumDoseIntervalMinutes: 480 });
    expect(e.list()[1].minimumDoseIntervalMinutes).toBe(480);
  });

  it('a retimed dose already taken today stays taken through the real save path', async () => {
    const today = getDateIsoInTimeZone(TZ);
    const e = executor([take(med(['08:00', '20:00']), today, '08:00')]);
    await e.run({ times24: ['09:00', '20:00'] });
    expect(isDoseTakenOn(e.list()[0], today, '09:00')).toBe(true);
  });

  it('a fasting policy reaches exactly the medication named', () => {
    const medications = [{ ...med(['08:00']), id: 'd3', name: 'فيتامين د3' }, { ...med(['08:00']), id: 'd', name: 'فيتامين د' }];
    const run = (item: object) => validateAndNormalizeSettingsPatch(DEFAULT_LIFE_PROFILE,
      { medicationFastingPolicies: [{ fastingPolicy: 'skip', ...item }] } as never, { medications } as never);
    expect(run({ name: 'فيتامين د' }).medicationFastingPolicies[0].medicationId).toBe('d');
    expect(run({ name: 'فيتامين د', medicationId: 'd' }).medicationFastingPolicies[0].medicationId).toBe('d');
    expect(run({ name: 'د3' }).medicationFastingPolicies[0].medicationId).toBe('d3');
    expect(run({ name: 'فيتامين' }).errors).toHaveLength(1);
  });
});

describe('spacing, safe time and adherence', () => {
  it('flags fasting shifts that break the user’s interval on every fast of a month', () => {
    const m = med(['08:00', '12:00', '16:00', '20:00'], { minimumDoseIntervalMinutes: 240 });
    const base = { isFastingToday: true, fajrMin: 285, maghribMin: 1080, suhoorMin: 270, iftarMin: 1105 };
    const fast = resolveMedicationDosesForDay(m, base).doses;
    const byTime = [...fast].sort((a, b) => a.effectiveMin - b.effectiveMin);
    byTime.forEach((d, i) => { if (i && d.effectiveMin - byTime[i - 1].effectiveMin < 240) expect(d.tooClose || d.collides).toBe(true); });
    expect(fast.some((d) => d.tooClose)).toBe(true);
    expect(resolveMedicationDosesForDay(m, { ...base, isFastingToday: false }).doses.some((d) => d.tooClose)).toBe(false);
    expect(resolveMedicationDosesForDay(med(['08:00', '08:05']), base).doses.some((d) => d.tooClose)).toBe(false);
  });

  it('measures overnight gaps only between consecutive days', () => {
    expect(closeDosePairs([480, 600], 480, true)).toEqual([{ from: 480, to: 600, gapMin: 120 }]);
    expect(closeDosePairs([0, 1200], 480, true)).toEqual([{ from: 1200, to: 0, gapMin: 240 }]);
    expect(closeDosePairs([0, 1200], 480, false)).toEqual([]);
    expect(closeDosePairs([360, 840, 1320], 480, true)).toEqual([]);
    expect(closeDosePairs([540], 1500, true)).toHaveLength(1);
    expect([[], [1, 4], [6, 0], [1, 2]].map(hasConsecutiveDays)).toEqual([true, false, true, true]);
  });

  it('a safe time on another day says so', () => {
    const now = Date.parse('2026-01-10T08:00:00Z');
    expect(safeDoseTimeAr(now + 3_600_000, TZ, now)).not.toMatch(/غداً/);
    expect(safeDoseTimeAr(now + 23 * 3_600_000, TZ, now)).toMatch(/^غداً /);
    expect(safeDoseTimeAr(now + 47 * 3_600_000, TZ, now)).toMatch(/^12\/1 /);
  });

  it('picks the dose that is really due after fasting moved it', () => {
    const m = med(['08:00', '16:00']);
    const due = new Map([['08:00', 1070], ['16:00', 385]]);
    expect(pickDoseKey(m, TODAY, 510, [], (k) => due.get(k)!)).toBe('16:00');
    expect(pickDoseKey(m, TODAY, 510)).toBe('08:00');
  });

  it('a medication added today or a finished course does not lower adherence', () => {
    let a = med(['08:00'], { createdDate: '2026-04-01' });
    for (let i = 13; i >= 0; i--) a = take(a, addDaysIso(TODAY, -i), '08:00');
    const b = take({ ...med(['09:00']), id: 'b', createdDate: TODAY }, TODAY, '09:00');
    expect(adherence14([a, b], TODAY).percent).toBe(100);
    let c = med(['08:00'], { courseEndDate: addDaysIso(TODAY, -3), courseEndSource: 'user', createdDate: '2026-04-01' });
    for (let i = 13; i >= 3; i--) c = take(c, addDaysIso(TODAY, -i), '08:00');
    expect(adherence14([c], TODAY).percent).toBe(100);
    const missed = applyDose(a, { dateIso: TODAY, todayIso: TODAY, doseKey: '08:00', action: 'undo' });
    expect(adherence14([missed], TODAY).percent).toBe(93);
  });
});
