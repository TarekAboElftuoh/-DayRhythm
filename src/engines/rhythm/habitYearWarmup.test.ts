import { afterEach, expect, it, vi } from 'vitest';
import { HOME_LOCATION } from '../prayerEngine';
import { DEFAULT_LIFE_PROFILE } from './constants';
import { registerHabitYearEnv, warmHabitYear } from './habitYearCheck';

const env = {
  todayIso: '2026-12-13', timeZone: 'Africa/Cairo',
  homeLocation: HOME_LOCATION, profile: DEFAULT_LIFE_PROFILE,
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('does no annual simulation on dashboard registration and cancels pending form work', () => {
  vi.useFakeTimers();
  vi.stubGlobal('window', globalThis);
  registerHabitYearEnv(env);
  expect(vi.getTimerCount()).toBe(0);
  const cancel = warmHabitYear();
  expect(vi.getTimerCount()).toBe(1);
  cancel?.();
  expect(vi.getTimerCount()).toBe(0);
});
