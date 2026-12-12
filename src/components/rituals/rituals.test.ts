import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PrayerTimeItem } from '../../types/rhythm/core';
import type { DayTask } from '../../types/rhythm/dayTask';
import { DashboardRituals, type RitualsModel } from './DashboardRituals';
import { activeRitualWindow, carriedTasks, loadDismissals, saveDismissals, visibleRitual } from './ritualWindow';

const TODAY = '2026-12-12';
const prayer = (id: PrayerTimeItem['id'], adhanMinutes: number): PrayerTimeItem =>
  ({ id, adhanMinutes, alarmMinutes: adhanMinutes - 3, nameAr: id, nameEn: id, emojiPair: '', isObligatory: true });
const prayers = [prayer('fajr', 310), prayer('dhuhr', 710), prayer('isha', 1110)];
const task = (over: Partial<DayTask> = {}): DayTask => ({
  id: 't1', title: 'مهمة', completed: false, listId: 'عام', priority: 'medium', subtasks: [], createdAt: 1,
  updatedAtMs: 1, scheduledDate: TODAY, rolledOver: true, ...over,
});

afterEach(() => vi.unstubAllGlobals());

const gate = { dayStartMin: 300, prayers, todayIso: TODAY, carriedCount: 1, dismissed: {} };

describe('ritual windows', () => {
  it('opens morning from wake until Dhuhr and night from Isha until midnight', () => {
    const at = (now: number) => activeRitualWindow(now, 300, prayers);
    expect([at(299), at(300), at(709), at(710), at(1109), at(1110), at(1439), at(0)])
      .toEqual([null, 'morning', 'morning', null, null, 'night', 'night', null]);
  });

  it('stays closed without prayer times', () => {
    expect(activeRitualWindow(400, 300, [])).toBeNull();
  });

  it('shows morning only when tasks carried over', () => {
    expect(visibleRitual({ ...gate, nowMin: 400 })).toBe('morning');
    expect(visibleRitual({ ...gate, nowMin: 400, carriedCount: 0 })).toBeNull();
    expect(visibleRitual({ ...gate, nowMin: 1200, carriedCount: 0 })).toBe('night');
  });

  it('honours a dismissal for that day only', () => {
    expect(visibleRitual({ ...gate, nowMin: 400, dismissed: { morning: TODAY } })).toBeNull();
    expect(visibleRitual({ ...gate, nowMin: 400, dismissed: { morning: '2026-12-11' } })).toBe('morning');
    expect(visibleRitual({ ...gate, nowMin: 1200, dismissed: { night: TODAY } })).toBeNull();
  });

  it('round-trips dismissals and survives bad storage', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v),
    });
    expect(loadDismissals()).toEqual({});
    expect(store.size).toBe(0);
    saveDismissals({ night: TODAY });
    expect(loadDismissals()).toEqual({ night: TODAY });
    store.set('dr.ritualDismiss.v1', '{bad');
    expect(loadDismissals()).toEqual({});
  });

  it('counts only open, untriaged rollovers', () => {
    const rows = [task(), task({ id: 'a', completed: true }), task({ id: 'b', rolledOver: undefined }),
      task({ id: 'c', deleted: true }), task({ id: 'd', gridVisibility: 'hidden' })];
    expect(carriedTasks(rows, TODAY).map((t) => t.id)).toEqual(['t1']);
  });
});

describe('DashboardRituals render', () => {
  const model = (over: Partial<RitualsModel> = {}): RitualsModel => ({
    dayTasks: { tasks: [], patch: () => undefined } as unknown as RitualsModel['dayTasks'],
    prayers, prayersReady: true, dailyRhythmPlan: { dayStartMin: 300 } as RitualsModel['dailyRhythmPlan'],
    nowMinutes: 800, todayCairoIso: TODAY, tomorrowCairoIso: '2026-12-13', activeTimeZone: 'Africa/Cairo',
    habits: [], displayedCupsLogged: 3, scheduledTargetCups: 8, showToast: undefined, ...over,
  });
  const html = (over?: Partial<RitualsModel>) => renderToStaticMarkup(createElement(DashboardRituals, { d: model(over) }));

  it('renders nothing outside both windows', () => {
    expect(html()).toBe('');
    expect(html({ nowMinutes: 400 })).toBe('');
  });

  it('renders the night recap with tomorrow Fajr in 12h', () => {
    const out = html({ nowMinutes: 1200 });
    expect(out).toContain('ختام اليوم');
    expect(out).toContain('05:10 ص');
    expect(out).toContain('3/8');
  });
});
