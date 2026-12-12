import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PrayerTimeItem } from '../../types/rhythm/core';
import type { DayTask } from '../../types/rhythm/dayTask';
import type { DayTimelinePlacedItem } from '../../engines/rhythm/timelineTypes';
import { DashboardRituals, type RitualsModel } from './DashboardRituals';
import { capacityCeilingHours, DEFAULT_CAPACITY_HOURS, hoursLabel, plannedMinutes } from './dailyCapacity';
import { activeRitualWindow, carriedTasks, loadDismissals, saveDismissals, visibleRitual } from './ritualWindow';

const TODAY = '2026-12-12';
const prayer = (id: PrayerTimeItem['id'], adhanMinutes: number): PrayerTimeItem =>
  ({ id, adhanMinutes, alarmMinutes: adhanMinutes - 3, nameAr: id, nameEn: id, emojiPair: '', isObligatory: true });
const prayers = [prayer('fajr', 310), prayer('dhuhr', 710), prayer('isha', 1110)];
const task = (over: Partial<DayTask> = {}): DayTask => ({
  id: 't1', title: 'مهمة', completed: false, listId: 'عام', priority: 'medium', subtasks: [], createdAt: 1,
  updatedAtMs: 1, scheduledDate: TODAY, rolledOver: true, ...over,
});
const placed = (startMin: number, durationMin: number, over: Partial<DayTimelinePlacedItem> = {}): DayTimelinePlacedItem => ({
  id: `p${startMin}`, kind: 'event', sourceId: `s${startMin}`, title: 'اجتماع', emoji: '📅', startMin, durationMin,
  endMin: startMin + durationMin, completed: false, energyCategory: 'deep_focus', ...over,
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

describe('daily capacity', () => {
  it('defaults the ceiling and treats null or 0 as none', () => {
    expect([capacityCeilingHours(undefined), capacityCeilingHours(6), capacityCeilingHours(null), capacityCeilingHours(0)])
      .toEqual([DEFAULT_CAPACITY_HOURS, 6, null, null]);
  });

  it('merges overlaps, skips habits and background, adds off-grid tasks once', () => {
    const items = [placed(600, 60), placed(630, 60), placed(800, 30, { kind: 'habit' }),
      placed(900, 30, { emoji: '💊' }), placed(1000, 30, { kind: 'task', dayTaskId: 't1' })];
    const tasks = [task({ durationMin: 30 }), task({ id: 'u', durationMin: 45 }),
      task({ id: 'x', durationMin: 45, scheduledDate: '2026-12-13' })];
    expect(plannedMinutes(items, tasks, TODAY)).toBe(90 + 30 + 45);
  });

  it('labels hours', () => {
    expect([hoursLabel(0), hoursLabel(45), hoursLabel(120), hoursLabel(150)]).toEqual(['0 س', '45 د', '2 س', '2 س 30 د']);
  });
});

describe('DashboardRituals render', () => {
  const model = (over: Partial<RitualsModel> = {}): RitualsModel => ({
    dayTasks: { tasks: [], patch: () => undefined } as unknown as RitualsModel['dayTasks'],
    prayers, prayersReady: true, dailyRhythmPlan: { dayStartMin: 300 } as RitualsModel['dailyRhythmPlan'],
    nowMinutes: 800, todayCairoIso: TODAY, tomorrowCairoIso: '2026-12-13', activeTimeZone: 'Africa/Cairo',
    habits: [], displayedCupsLogged: 3, scheduledTargetCups: 8, todayPlaced: [],
    lifeProfile: { hideDailyCapacity: true } as RitualsModel['lifeProfile'], showToast: undefined, ...over,
  });
  const html = (over?: Partial<RitualsModel>) => renderToStaticMarkup(createElement(DashboardRituals, { d: model(over) }));

  it('renders nothing outside both windows with capacity hidden', () => {
    expect(html()).toBe('');
    expect(html({ nowMinutes: 400 })).toBe('');
  });

  it('renders the night recap with tomorrow Fajr in 12h', () => {
    const out = html({ nowMinutes: 1200 });
    expect(out).toContain('ختام اليوم');
    expect(out).toContain('05:10 ص');
    expect(out).toContain('3/8');
  });

  it('warns calmly past the ceiling', () => {
    const out = html({ todayPlaced: [placed(600, 120)], lifeProfile: { dailyCapacityHours: 1 } as RitualsModel['lifeProfile'] });
    expect(out).toContain('role="meter"');
    expect(out).toContain('أكثر من سقفك');
  });
});
