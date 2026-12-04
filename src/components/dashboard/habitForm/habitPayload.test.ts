import { describe, expect, it } from 'vitest';
import type { DynamicHabit, DynamicHabitAnchor } from '../../../types/dayrhythm';
import { sanitizeDynamicHabit } from '../../../firebase/sanitizeHabit';
import { previewMagnetSlot } from '../../../engines/rhythm/habitMagnet';
import { resolveHabitAlarmMin } from '../../../engines/rhythm/habitSchedule';
import { ISO, linked, plan, prayers, profile, sunSessions } from '../../../engines/rhythm/magnetFixtures.test-helpers';
import { buildHabitPayload, formFieldsFromHabit } from './habitPayload';

const ANCHORS: DynamicHabitAnchor[] = [
  'after-wake', 'before-sleep', 'after-fajr', 'sunrise-light', 'duha', 'after-dhuhr', 'after-asr', 'pre-maghrib',
  'after-maghrib', 'after-isha', 'sun-morning', 'sun-noon', 'sun-evening', 'sun-morning-end', 'sun-noon-end',
  'sun-evening-end', 'any-free-slot',
];
const base = (anchor: DynamicHabitAnchor): DynamicHabit =>
  ({ id: 'h', title: 't', status: 'active', anchor, durationMin: 15, completedDates: [] });
/** Open the form on a habit and save it untouched. */
const resave = (h: DynamicHabit) => sanitizeDynamicHabit({ ...h, ...buildHabitPayload(formFieldsFromHabit(h, ISO)) });
const alarm = (h: DynamicHabit) => resolveHabitAlarmMin(h, ISO, prayers, plan, profile, sunSessions);

describe('habit form save', () => {
  const SUN_STARTS: DynamicHabitAnchor[] = ['sun-morning', 'sun-noon', 'sun-evening'];
  it.each(ANCHORS.filter((a) => !SUN_STARTS.includes(a)))('opening and saving an old "%s" habit keeps its time and adds no magnet', (anchor) => {
    const saved = resave(base(anchor));
    expect('magnet' in saved).toBe(false);
    expect(saved.anchor).toBe(anchor);
    expect(alarm(saved)).toBe(alarm(base(anchor)));
  });

  it.each(SUN_STARTS)('saving an old "%s" habit links it after that window with a 1-min gap', (anchor) => {
    expect(resave(base(anchor)).magnet).toEqual({ period: anchor, edge: 'after', offsetMin: 1 });
  });

  it('keeps the constraint fields through open and save', () => {
    const extra = { reminderOnly: true, allowOverlapWith: ['hab_a'], suhoorPolicy: 'skip-fasting' } as const;
    expect(resave({ ...base('duha'), ...extra, allowOverlapWith: ['hab_a'] })).toMatchObject(extra);
  });

  it('keeps an existing magnet and writes its backup anchor', () => {
    const saved = resave(linked('h', 'dhuhr', 'before'));
    expect(saved.magnet).toEqual({ period: 'dhuhr', edge: 'before' });
    expect(saved.anchor).toBe('duha');
    expect(saved.fixedTime24).toBeUndefined();
  });

  it('sends an explicit empty magnet after detaching, so the update clears it', () => {
    const detached = { ...formFieldsFromHabit(linked('h', 'dhuhr', 'after'), ISO), magnet: null, fixedTime24: '12:20' };
    const payload = buildHabitPayload(detached);
    expect('magnet' in payload && payload.magnet === undefined).toBe(true);
    expect(payload.fixedTime24).toBe('12:20');
  });
});

describe('previewMagnetSlot', () => {
  const ctx = { todayIso: ISO, weekday: 2, prayers, plan, profile, sunSessions };
  const magnet = { period: 'dhuhr', edge: 'after' } as const;

  it('stacks a new habit behind saved ones and keeps an edited habit in its own place', () => {
    const saved = [linked('a', 'dhuhr', 'after'), linked('b', 'dhuhr', 'after')];
    expect(previewMagnetSlot(null, magnet, 15, saved, ctx)?.startMin).toBe(770);
    expect(previewMagnetSlot('a', magnet, 15, saved, ctx)?.startMin).toBe(740);
  });

  it('shows a time even for a habit that is not due today', () => {
    expect(previewMagnetSlot(null, magnet, 15, [], ctx)?.startMin).toBe(740);
  });
});
