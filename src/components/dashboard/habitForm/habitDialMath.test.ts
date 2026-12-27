import { describe, expect, it } from 'vitest';
import { previewMagnetSlot } from '../../../engines/rhythm/habitMagnet';
import { ISO, plan, prayers, profile, sunSessions } from '../../../engines/rhythm/magnetFixtures.test-helpers';
import type { HabitMagnet } from '../../../types/dayrhythm';
import { linkedDialMin } from './habitDialMath';
import { dialHandle } from './radialDialMath';

const DUR = 15;
const dialMin = (magnet: HabitMagnet, sessions: typeof sunSessions, reminderOnly = false) =>
  linkedDialMin(
    previewMagnetSlot(null, magnet, DUR, [], { todayIso: ISO, weekday: 2, prayers, plan, profile, sunSessions: sessions }, undefined, reminderOnly),
    magnet,
    sessions
  );

describe('dial pointer after a sunlight anchor click', () => {
  it('places start and pins the dial handle onto the real sun boundary, never 12:00 ص, when the session is off or cloudy', () => {
    const off = sunSessions.map((s) => ({ ...s, enabled: false }));
    const cloudy = sunSessions.map((s) => ({ ...s, isCloudBlocked: true }));
    for (const variant of [off, cloudy]) {
      for (const s of sunSessions) {
        const period = `sun-${s.id}` as HabitMagnet['period'];
        const beforeStart = dialMin({ period, edge: 'before' }, variant)!;
        expect(beforeStart).toBe(s.startMinutes - DUR);
        expect(dialHandle(beforeStart, DUR, 'before', null).min).toBe(s.startMinutes);

        const afterStart = dialMin({ period, edge: 'after' }, variant)!;
        expect(afterStart).toBe(s.endMinutes);
        expect(dialHandle(afterStart, DUR, 'after', null).min).toBe(s.endMinutes);

        // Reminder (0 duration) starts right on the sun start minute.
        expect(dialMin({ period, edge: 'before' }, variant, true)).toBe(s.startMinutes);
      }
    }
  });

  it('honors magnet offsetMin on unavailable sun sessions', () => {
    const cloudy = sunSessions.map((s) => ({ ...s, isCloudBlocked: true }));
    const s = sunSessions.find((x) => x.id === 'morning')!;
    const beforeStart = dialMin({ period: 'sun-morning', edge: 'before', offsetMin: 10 }, cloudy)!;
    expect(beforeStart).toBe(s.startMinutes - 10 - DUR);
    expect(dialHandle(beforeStart, DUR, 'before', null).min).toBe(s.startMinutes - 10);
    expect(dialMin({ period: 'sun-morning', edge: 'after', offsetMin: 10 }, cloudy)).toBe(s.endMinutes + 10);
  });

  it('falls through to the anchor default when no session exists', () => {
    expect(dialMin({ period: 'sun-noon', edge: 'before' }, [])).toBeNull();
  });

  it('keeps the resolved slot start for an available session (before and after)', () => {
    expect(dialMin({ period: 'sun-morning', edge: 'before' }, sunSessions)).toBe(360);
    expect(dialMin({ period: 'sun-morning', edge: 'after' }, sunSessions)).toBe(387);
  });
});
