// @vitest-environment happy-dom
/** Audit 3.4: the real controller stays still on a quiet minute, and still moves when a minute matters. */
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('firebase/firestore', () => import('./syncScenario/fakeFirestore'));
vi.mock('../firebase/core', async () => (await import('./syncScenario/fakeAccount')).firebaseCore);
vi.mock('../services/googleCalendarAuth', async (original) =>
  ({ ...await original<object>(), ...(await import('./syncScenario/fakeAccount')).calendarAuth }));
vi.mock('../services/googleDriveStorage', async (original) =>
  ({ ...await original<object>(), ...(await import('./syncScenario/fakeAccount')).driveStorage }));
const calls = vi.hoisted(() => ({ order: [] as string[], alarms: [] as unknown[], reminders: [] as Array<{ minute: number; sanctuary: string }> }));
vi.mock('./useAlarmSchedulerEffect', async () => {
  const { useEffect } = await import('react');
  return { useAlarmSchedulerEffect: (p: { sunlightSessions: unknown }) => {
    useEffect(() => { calls.order.push('alarms'); calls.alarms.push(p.sunlightSessions); }, [p.sunlightSessions]);
  } };
});
vi.mock('./useRemindersEffect', async () => {
  const { useEffect } = await import('react');
  return { useRemindersEffect: (p: { nowTickMin: number; activeSanctuary: { type: string } }) => {
    useEffect(() => {
      calls.reminders.push({ minute: p.nowTickMin, sanctuary: p.activeSanctuary.type });
    }, [p.nowTickMin, p.activeSanctuary.type]);
  } };
});

import { createElement, useEffect } from 'react';
import { AppMinuteEffects } from './AppMinuteEffects';
import { getMinuteTick, setQuietRemainingSec } from './stores/clockStore';
import { setFirestoreSynced, triggerSyncPulse } from './stores/syncStatusStore';
import { advance, endScenario, startScenario } from './syncScenario/launchApp';
import { useAppController, type AppControllerModel } from './useAppController';

let rootRenders = 0;
let app: AppControllerModel;
function Root() {
  rootRenders += 1;
  app = useAppController();
  useEffect(() => { calls.order.push('root'); });
  return createElement(AppMinuteEffects, { input: app.minuteEffects });
}
const MINUTE = 60_000;
/** Jumps to `minute` of today (Cairo) and refocuses the window, as when a sleeping PC wakes up. */
const wakeAt = async (minute: number) => {
  vi.setSystemTime(Date.now() + (minute - getMinuteTick()) * MINUTE);
  await act(async () => { window.dispatchEvent(new Event('focus')); });
};

beforeEach(async () => {
  startScenario();
  rootRenders = 0;
  calls.order.length = calls.alarms.length = calls.reminders.length = 0;
  render(createElement(Root));
  await advance(5_000);
});
afterEach(endScenario);

it('does not re-render the root on quiet minutes, while the minute effects keep running', async () => {
  const [renders, alarms, reminders, minute] = [rootRenders, calls.alarms.length, calls.reminders.length, getMinuteTick()];
  await advance(3 * MINUTE);
  expect(getMinuteTick()).toBe(minute + 3);
  expect(rootRenders).toBe(renders);
  expect(calls.reminders.length).toBe(reminders + 3);
  expect(calls.alarms.length).toBe(alarms + 3);
});

it('still flushes the phone actions queue every minute while a dose is ahead, without the root', async () => {
  const flush = vi.fn();
  vi.stubGlobal('DayRhythmQuickActions', { postMessage: flush });
  await act(async () => { app.handleAddMedication({ name: 'Dose', times24: ['11:00'] } as never); });
  await advance(MINUTE);
  expect(app.nextMedicationQuick?.name).toBe('Dose');
  const [renders, flushes] = [rootRenders, flush.mock.calls.length];
  await advance(2 * MINUTE);
  expect(flush.mock.calls.length).toBe(flushes + 2);
  expect(rootRenders).toBe(renders);
});

it('does not re-render the root on sync and quiet-countdown changes', async () => {
  const renders = rootRenders;
  await act(async () => { setFirestoreSynced(true); triggerSyncPulse(); setQuietRemainingSec(600); });
  expect(rootRenders).toBe(renders);
});

it('runs the minute effects after the root effects on launch', () => {
  expect(calls.order[0]).toBe('root');
  expect(calls.order).toContain('alarms');
});

it('shows a prayer silence to the root and to the reminders in the same minute', async () => {
  const dhuhr = app.prayers.find((p) => p.id === 'dhuhr')!.adhanMinutes;
  await wakeAt(dhuhr - 5);
  while (app.activeSanctuary.type !== 'prayer' && getMinuteTick() < dhuhr + 60) await advance(MINUTE);
  expect(app.activeSanctuary.type).toBe('prayer');
  const start = getMinuteTick();
  expect(calls.reminders.filter((r) => r.minute === start)).toEqual([{ minute: start, sanctuary: 'prayer' }]);
  while (app.activeSanctuary.type === 'prayer' && getMinuteTick() < dhuhr + 180) await advance(MINUTE);
  expect(app.activeSanctuary.type).not.toBe('prayer');
});

it('moves the root to the next date at midnight', async () => {
  const before = app.todayCairoIso;
  await wakeAt(1439);
  expect(getMinuteTick()).toBe(1439);
  expect(app.todayCairoIso).toBe(before);
  await advance(MINUTE);
  expect(getMinuteTick()).toBe(0);
  expect(app.todayCairoIso > before).toBe(true);
});
