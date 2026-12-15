import { describe, expect, it } from 'vitest';
import { previewMagnetSlot } from '../../../engines/rhythm/habitMagnet';
import { ISO, plan, prayers, profile, sunSessions } from '../../../engines/rhythm/magnetFixtures.test-helpers';
import type { HabitMagnet } from '../../../types/dayrhythm';
import { linkedDialMin } from './habitDialMath';

const dialMin = (magnet: HabitMagnet, sessions: typeof sunSessions) =>
  linkedDialMin(
    previewMagnetSlot(null, magnet, 15, [], { todayIso: ISO, weekday: 2, prayers, plan, profile, sunSessions: sessions }),
    magnet,
    sessions
  );

describe('dial pointer after a sunlight anchor click', () => {
  it('lands on the real sun time, never 12:00 ص, when the session is off', () => {
    const off = sunSessions.map((s) => ({ ...s, enabled: false }));
    for (const s of sunSessions) {
      const period = `sun-${s.id}` as HabitMagnet['period'];
      expect(dialMin({ period, edge: 'before' }, off)).toBe(s.startMinutes);
      expect(dialMin({ period, edge: 'after' }, off)).toBe(s.endMinutes);
    }
  });

  it('falls through to the anchor default when no session exists', () => {
    expect(dialMin({ period: 'sun-noon', edge: 'before' }, [])).toBeNull();
  });

  it('keeps the resolved slot start for an available session', () => {
    expect(dialMin({ period: 'sun-morning', edge: 'after' }, sunSessions)).toBe(387);
  });
});
