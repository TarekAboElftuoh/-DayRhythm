/** Round 1: no more merged sun-habit alert; "معها" habits migrate; sun alerts and «تم» stay intact. */
import { describe, expect, it, vi } from 'vitest';
import type { DynamicHabit } from '../types/dayrhythm';
import { sanitizeDynamicHabit } from '../firebase/sanitizeHabit';
import { migrateSunHabit } from '../engines/rhythm/migrateSunHabits';
import { DYNAMIC_HABIT_ANCHOR_LABELS } from '../engines/rhythm/habitAnchors';
import { magnetPeriodLabelAr } from '../engines/rhythm/habitMagnet';
import { checkSolarReminders } from './reminderCheckers/prayerSolarCheckers';
import type { UseRemindersEffectParams } from './reminderCheckers/types';
import { useHabitFormState } from '../components/dashboard/useHabitFormState';

const state = vi.hoisted(() => ({ initial: [] as unknown[] }));
vi.mock('react', () => ({
  useCallback: (f: unknown) => f,
  useMemo: () => undefined,
  useState: (v: unknown) => { state.initial.push(v); return [v, () => {}]; },
}));

describe('legacy "معها" migration', () => {
  it.each(['sun-morning', 'sun-noon', 'sun-evening'] as const)('%s becomes "بعد" with a 1-min gap', (anchor) => {
    const saved = sanitizeDynamicHabit({ id: 'h', title: 't', anchor, fusedDescriptionAr: 'قديم' } as Partial<DynamicHabit>);
    expect(saved.magnet).toEqual({ period: anchor, edge: 'after', offsetMin: 1 });
    expect(saved.anchor).toBe(`${anchor}-end`);
    expect(saved).not.toHaveProperty('fusedDescriptionAr');
    expect(sanitizeDynamicHabit(saved)).toEqual(saved);
  });

  it('touches nothing else', () => {
    expect(migrateSunHabit({ anchor: 'sunrise-light' })).toEqual({ anchor: 'sunrise-light', magnet: undefined });
  });
});

describe('sun window names', () => {
  it('uses one name on link chips and anchors', () => {
    const names = { 'sun-morning': 'ضوء الشروق', 'sun-noon': 'شمس الظهيرة', 'sun-evening': 'الشمس الحمراء' } as const;
    for (const [anchor, name] of Object.entries(names) as Array<[keyof typeof names, string]>) {
      expect(magnetPeriodLabelAr(anchor)).toBe(name);
      expect(DYNAMIC_HABIT_ANCHOR_LABELS[anchor].labelAr).toBe(name);
    }
  });
});

describe('red-sun alert', () => {
  it('has no standalone duplicate while the Red Sun session is on', () => {
    const triggerTaskAlert = vi.fn(() => true);
    checkSolarReminders(
      {
        includePrayerAnchors: true, lowEnergyActive: false, sunlightEnabled: true,
        sunWindowSessions: [{ id: 'evening', enabled: true }], prayers: [{ id: 'maghrib', adhanMinutes: 1080 }],
        firedReminderKeysRef: { current: new Set() }, triggerTaskAlert,
      } as unknown as UseRemindersEffectParams,
      { todayIso: '2026-01-01', todayW: 4, canFireScheduled: () => true }
    );
    expect(triggerTaskAlert).not.toHaveBeenCalled();
  });
});

describe('new habit form', () => {
  it('defaults to "أي وقت متاح"', () => {
    state.initial.length = 0;
    useHabitFormState({ habits: [], todayCairoIso: '2026-01-01', activeBlocks: [] } as never);
    expect(state.initial).toContain('any-free-slot');
    expect(DYNAMIC_HABIT_ANCHOR_LABELS['any-free-slot'].labelAr).toBe('أي وقت متاح');
    expect(state.initial).not.toContain('sunrise-light');
  });
});
