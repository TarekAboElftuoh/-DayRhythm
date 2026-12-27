import { editedMedProposal, medicationFormIssue } from './medDraftSession';
import { describe, expect, it } from 'vitest';
import { mergeCourseEnd } from '../../../hooks/medications/doseMath';
import type { MedicationItem } from '../../../types/dayrhythm';
import { snapAmountForUnit, stepsForUnit } from './DoseInstructionPicker';
import {
  createEmptyDraft,
  draftDoseTime24,
  draftFromMed,
  isDraftDirty,
  parseStock,
  toAddInput,
  toUpdateProposal,
  type MedDraft,
} from './medDraft';

const CTX = { todayIso: '2026-12-09', fallbackTime24: '08:00' };
const med = (over: Partial<MedicationItem> = {}): MedicationItem => ({
  id: 'm1', name: 'دواء', time24: '08:00', times24: ['08:00', '20:00'], doseNote: 'بعد الأكل',
  takenDateKey: '', calendarEventId: '', remainingDoses: 10, totalDoses: 30, ...over,
});
const draft = (over: Partial<MedDraft> = {}): MedDraft => ({ ...createEmptyDraft(), name: 'X', ...over });
const doseSettings: Pick<MedDraft, 'doseAnchors' | 'packSize' | 'stripSize'> = {
  doseAnchors: { '08:00': { ref: 'wake', edge: 'after', offsetMin: 15 } },
  packSize: 42,
  stripSize: 14,
};

describe('createEmptyDraft', () => {
  it('matches add-form defaults', () => {
    expect(createEmptyDraft()).toEqual({
      name: '', doseNote: '', times24: [], daysOfWeek: [], fastingPolicy: 'auto-nearest',
      doseAnchors: {}, remainingDoses: '', packSize: 30, stripSize: 10, refillAlertDays: 3, courseEndDate: '',
    });
  });
});

describe('draftFromMed', () => {
  it('mirrors edit-open state', () => {
    expect(draftFromMed(med({ daysOfWeek: [1, 3], fastingPolicy: 'skip', refillAlertDays: 5, ...doseSettings }))).toEqual({
      name: 'دواء', doseNote: 'بعد الأكل', times24: ['08:00', '20:00'], daysOfWeek: [1, 3],
      fastingPolicy: 'skip', remainingDoses: '10', refillAlertDays: 5, courseEndDate: '',
      ...doseSettings,
    });
  });
  it('falls back to time24, empty list, defaults', () => {
    expect(draftFromMed(med({ times24: [] })).times24).toEqual(['08:00']);
    expect(draftFromMed(med({ times24: undefined, time24: '' })).times24).toEqual([]);
    const d = draftFromMed(med({ fastingPolicy: undefined, refillAlertDays: undefined, daysOfWeek: undefined }));
    expect(d).toMatchObject({
      fastingPolicy: 'auto-nearest', refillAlertDays: 3, daysOfWeek: [],
      doseAnchors: {}, packSize: 30, stripSize: 10,
    });
  });
  it('untracked stock (-1 / missing) → blank', () => {
    expect(draftFromMed(med({ remainingDoses: -1 })).remainingDoses).toBe('');
    expect(draftFromMed(med({ remainingDoses: undefined })).remainingDoses).toBe('');
    expect(draftFromMed(med({ remainingDoses: 0 })).remainingDoses).toBe('0');
  });
  it('keeps course end + source, copies arrays', () => {
    const m = med({ courseEndDate: '2027-01-01', courseEndSource: 'user' });
    const d = draftFromMed(m);
    expect(d).toMatchObject({ courseEndDate: '2027-01-01', courseEndSource: 'user' });
    d.times24.push('09:00');
    expect(m.times24).toEqual(['08:00', '20:00']);
  });
});

describe('isDraftDirty', () => {
  const base = draftFromMed(med({ daysOfWeek: [1, 3] }));
  it('clean when equal, ignoring whitespace and order', () => {
    expect(isDraftDirty(base, base)).toBe(false);
    expect(isDraftDirty({ ...base, name: ' دواء ', times24: ['20:00', '08:00'], daysOfWeek: [3, 1] }, base)).toBe(false);
  });
  it.each<Partial<MedDraft>>([
    { name: 'غيره' }, { doseNote: 'x' }, { times24: ['08:00'] }, { daysOfWeek: [] },
    { fastingPolicy: 'skip' }, { remainingDoses: '9' }, { refillAlertDays: 4 },
    { courseEndDate: '2027-01-01' }, { courseEndSource: 'gemini' },
    { doseAnchors: doseSettings.doseAnchors }, { packSize: 42 }, { stripSize: 14 },
  ])('dirty on %o', (over) => {
    expect(isDraftDirty({ ...base, ...over }, base)).toBe(true);
  });
  it('compares anchor fields by dose key regardless of insertion order', () => {
    const anchors = draftFromMed(med({
      doseAnchors: { ...doseSettings.doseAnchors, '20:00': { ref: 'sleep', edge: 'before', offsetMin: 30 } },
    }));
    expect(isDraftDirty({
      ...anchors, doseAnchors: { '20:00': anchors.doseAnchors['20:00'], '08:00': anchors.doseAnchors['08:00'] },
    }, anchors)).toBe(false);
    expect(isDraftDirty({ ...anchors, doseAnchors: {} }, anchors)).toBe(true);
  });
});

describe('parseStock', () => {
  it.each([
    ['', -1], ['  ', -1], ['abc', -1], ['0', 0], ['12.6', 13], ['-5', 0], ['501', 500], ['9999', 500],
  ])('%j → %i', (raw, out) => expect(parseStock(raw)).toBe(out));
});

describe('toAddInput', () => {
  it('sends totalDoses = remainingDoses and trims', () => {
    const out = toAddInput(draft({ name: '  اسم ', doseNote: ' ن ', times24: ['09:00'], remainingDoses: '20', daysOfWeek: [] }), CTX);
    expect(out).toEqual({
      name: 'اسم', time24: '09:00', times24: ['09:00'], daysOfWeek: [], fastingPolicy: 'auto-nearest',
      doseNote: 'ن', courseEndDate: '2026-12-28',
      remainingDoses: 20, totalDoses: 20, refillAlertDays: 3,
      doseAnchors: {}, packSize: 30, stripSize: 10,
    });
  });
  it('untracked → -1 for both stock fields, empty course end', () => {
    expect(toAddInput(draft(), CTX)).toMatchObject({ remainingDoses: -1, totalDoses: -1, courseEndDate: '' });
  });
  it('clamps stock 0..500', () => {
    expect(toAddInput(draft({ remainingDoses: '9999' }), CTX)).toMatchObject({ remainingDoses: 500, totalDoses: 500 });
    expect(toAddInput(draft({ remainingDoses: '-3' }), CTX)).toMatchObject({ remainingDoses: 0, totalDoses: 0 });
  });
  it('falls back to picker time when no chips', () => {
    expect(toAddInput(draft(), CTX)).toMatchObject({ time24: '08:00', times24: ['08:00'] });
  });
  it('caps at 6 doses, first is time24', () => {
    const ts = ['01:00', '02:00', '03:00', '04:00', '05:00', '06:00', '07:00', '08:00'];
    const out = toAddInput(draft({ times24: ts }), CTX);
    expect(out.times24).toEqual(ts.slice(0, 6));
    expect(out.time24).toBe('01:00');
  });
  it('course end = estimate over planned doses', () => {
    // 10 stock, 2/day → 5 days → ends today + 4
    expect(toAddInput(draft({ remainingDoses: '10', times24: ['08:00', '20:00'] }), CTX).courseEndDate).toBe('2026-12-13');
    expect(toAddInput(draft({ remainingDoses: '0' }), CTX).courseEndDate).toBe('');
  });
});

describe('toUpdateProposal', () => {
  const m = med();
  it('never sends totalDoses; no estimate as course end', () => {
    const out = toUpdateProposal(m, draft({ name: ' ن ', times24: ['09:00', '21:00'], remainingDoses: '10' }), CTX);
    expect(out).toEqual({
      operation: 'update', medicationId: 'm1', name: 'ن', time24: '09:00', times24: ['09:00', '21:00'],
      daysOfWeek: [], fastingPolicy: 'auto-nearest', doseNote: '', courseEndDate: undefined,
      remainingDoses: 10, refillAlertDays: 3,
      doseAnchors: {}, packSize: 30, stripSize: 10,
    });
    expect('totalDoses' in out).toBe(false);
    expect('courseEndSource' in out).toBe(false);
  });
  it('untracked → -1, clamp 0..500, 6-dose cap, picker fallback', () => {
    expect(toUpdateProposal(m, draft(), CTX)).toMatchObject({ remainingDoses: -1, times24: ['08:00'] });
    expect(toUpdateProposal(m, draft({ remainingDoses: '700' }), CTX).remainingDoses).toBe(500);
    const ts = ['01:00', '02:00', '03:00', '04:00', '05:00', '06:00', '07:00'];
    expect(toUpdateProposal(m, draft({ times24: ts }), CTX).times24).toHaveLength(6);
  });
  it('sourced course end is sent with its source', () => {
    const out = toUpdateProposal(m, draft({ courseEndDate: '2027-01-01', courseEndSource: 'user' }), CTX);
    expect(out).toMatchObject({ courseEndDate: '2027-01-01', courseEndSource: 'user' });
  });
  it('unsourced guess dropped → mergeCourseEnd clears stock guess, keeps real end', () => {
    const guess = med({ courseEndDate: '2026-12-20' });
    const o1 = toUpdateProposal(guess, draftFromMed(guess), CTX);
    expect(o1.courseEndDate).toBeUndefined();
    expect(mergeCourseEnd(guess, o1.courseEndDate, o1.courseEndSource ?? 'gemini').courseEndDate).toBe('');
    const real = med({ courseEndDate: '2030-01-01', courseEndSource: 'user' });
    const o2 = toUpdateProposal(real, draftFromMed(real), CTX);
    expect(mergeCourseEnd(real, o2.courseEndDate, o2.courseEndSource ?? 'gemini'))
      .toEqual({ courseEndDate: '2030-01-01', courseEndSource: 'user' });
  });
  it('round trip: untouched draft keeps fields', () => {
    const out = toUpdateProposal(m, draftFromMed(m), CTX);
    expect(out).toMatchObject({ name: 'دواء', times24: ['08:00', '20:00'], doseNote: 'بعد الأكل', remainingDoses: 10 });
  });
});

it('adds and updates the same anchor and stock sizes under the saved dose keys', () => {
  const input = draftFromMed(med(doseSettings));
  expect(toAddInput(input, CTX)).toMatchObject(doseSettings);
  expect(toUpdateProposal(med(), input, CTX)).toMatchObject(doseSettings);
  const removed = { ...input, times24: ['20:00'] };
  expect(toAddInput(removed, CTX).doseAnchors).toEqual({});
  expect(toUpdateProposal(med(), removed, CTX).doseAnchors).toEqual({});
});

it('resolves anchors across midnight for previews and conflicts while saving their original keys', () => {
  const input = draft({
    times24: ['22:00'],
    doseAnchors: { '22:00': { ref: 'sleep', edge: 'before', offsetMin: 15 } },
  });
  const ctx = { prayers: [], plan: { dayStartMin: 300, bedtimeMin: 5, weekday: 3 } };
  expect(draftDoseTime24('22:00', input.doseAnchors, ctx)).toBe('23:50');
  expect(draftDoseTime24('22:00', input.doseAnchors)).toBe('22:00');
  expect(toUpdateProposal(med(), input, CTX)).toMatchObject({
    times24: ['22:00'], doseAnchors: input.doseAnchors,
  });
});

describe('unit-aware dose step ladders', () => {
  it('enforces unit ladders and snaps invalid amounts when switching units', () => {
    expect(stepsForUnit('قرص')).toEqual([0.5, 1, 1.5, 2, 3]);
    expect(stepsForUnit('كبسولة')).toEqual([1, 2, 3, 4]);
    expect(stepsForUnit('بخة')).toEqual([1, 2, 3, 4]);
    expect(stepsForUnit('قطرة')).toEqual([1, 2, 3, 4]);
    expect(stepsForUnit('مل')).toEqual([1, 2.5, 5, 10, 15]);
    expect(snapAmountForUnit(0.5, 'كبسولة')).toBe(1);
    expect(snapAmountForUnit(15, 'بخة')).toBe(4);
    expect(snapAmountForUnit(null, 'مل')).toBeNull();
  });
});

describe('guided medication editor', () => {
  it('preserves an untimed legacy schedule and live stock when only the note changes', () => {
    const legacy = med({ time24: '', times24: undefined, refillAlertDays: 4 });
    const initial = draftFromMed(legacy);
    const edited = { ...initial, doseNote: 'ملاحظة جديدة' };
    expect(medicationFormIssue(edited, true)).toBe('');
    expect(editedMedProposal({ ...legacy, remainingDoses: 2 }, initial, edited)).toEqual({
      operation: 'update', medicationId: legacy.id, name: legacy.name, doseNote: edited.doseNote,
    });
    expect(editedMedProposal(legacy, initial, { ...edited, times24: ['08:00'] })).toMatchObject({
      time24: '08:00', times24: ['08:00'],
    });
  });

  it('requires a name and an explicit time for new schedules, and explains locked doses', () => {
    const empty = createEmptyDraft();
    expect(medicationFormIssue(empty, false)).toContain('اسم');
    const named = { ...empty, name: 'علاج' };
    expect(medicationFormIssue(named, false)).toContain('موعد');
    const scheduled = { ...named, times24: ['08:00'] };
    expect(medicationFormIssue(scheduled, false, 'النوم')).toContain('النوم');
    expect(medicationFormIssue(scheduled, false)).toBe('');
  });
});
