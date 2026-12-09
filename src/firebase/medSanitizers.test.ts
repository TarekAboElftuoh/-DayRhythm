import { describe, expect, it } from 'vitest';
import type { MedicationItem } from '../types/dayrhythm';
import { sanitizeMedicationItem } from './medSanitizers';

const base = { id: 'm1', name: 'x', time24: '08:00', times24: ['08:00', '20:00'] } as Partial<MedicationItem>;
const run = (extra: Record<string, unknown>) => sanitizeMedicationItem({ ...base, ...extra } as Partial<MedicationItem>);

describe('doseAnchors', () => {
  it('keeps valid entries', () => {
    const item = run({ doseAnchors: { '08:00': { ref: 'fajr', edge: 'after', offsetMin: 15 } } });
    expect(item.doseAnchors).toEqual({ '08:00': { ref: 'fajr', edge: 'after', offsetMin: 15 } });
  });

  it('drops orphan keys, bad refs, disallowed edges, non-numeric offsets', () => {
    const item = run({
      doseAnchors: {
        '09:00': { ref: 'fajr', edge: 'after', offsetMin: 0 },
        '08:00': { ref: 'wake', edge: 'before', offsetMin: 0 },
        '20:00': { ref: 'nope', edge: 'after', offsetMin: 0 },
      },
    });
    expect(item.doseAnchors).toBeUndefined();
    expect(run({ doseAnchors: { '08:00': { ref: 'sleep', edge: 'before', offsetMin: 'x' } } }).doseAnchors).toBeUndefined();
  });

  it('clamps offset to 0..120 on the 5-min step', () => {
    const item = run({
      doseAnchors: {
        '08:00': { ref: 'dhuhr', edge: 'before', offsetMin: 999 },
        '20:00': { ref: 'isha', edge: 'after', offsetMin: -20 },
      },
    });
    expect(item.doseAnchors?.['08:00']?.offsetMin).toBe(120);
    expect(item.doseAnchors?.['20:00']?.offsetMin).toBe(0);
    expect(run({ doseAnchors: { '08:00': { ref: 'asr', edge: 'after', offsetMin: 13 } } }).doseAnchors?.['08:00']?.offsetMin).toBe(15);
  });

  it('omits the field when absent or not an object', () => {
    expect('doseAnchors' in run({})).toBe(false);
    expect(run({ doseAnchors: 'bad' }).doseAnchors).toBeUndefined();
  });
});

describe('stripSize', () => {
  it('clamps to 1..100', () => {
    expect(run({ stripSize: 500 }).stripSize).toBe(100);
    expect(run({ stripSize: 10 }).stripSize).toBe(10);
    expect(run({ stripSize: 1 }).stripSize).toBe(1);
  });

  it('drops invalid or unset', () => {
    expect(run({}).stripSize).toBeUndefined();
    expect(run({ stripSize: 0 }).stripSize).toBeUndefined();
    expect(run({ stripSize: -4 }).stripSize).toBeUndefined();
    expect(run({ stripSize: 'x' }).stripSize).toBeUndefined();
    expect(run({ stripSize: Number.NaN }).stripSize).toBeUndefined();
  });

  it('keeps packSize 0..500 intact', () => {
    expect(run({ packSize: 900, stripSize: 10 }).packSize).toBe(500);
    expect(run({ packSize: 28 }).packSize).toBe(28);
  });
});
