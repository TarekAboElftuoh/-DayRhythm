/** Audit P1-1: a missing optional id must not make Firestore refuse an alert write. */
import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('firebase/firestore', () => import('../../app/syncScenario/fakeFirestore'));
vi.mock('../../firebase/core', () => ({ db: {} }));

import { cloud } from '../../app/syncScenario/fakeFirestore';
import { registerActiveAlarm } from './alarms';
import { broadcastAlertTrigger } from './alertSessions';
import { broadcastAlertDismiss, emitCloudLiveSignal } from './liveSignals';

const alarm = (id: string) => cloud.get(`users/u/active_alarms/${id}`);
const user = () => cloud.get('users/u') as { syncSignal?: { scope?: string; extra?: object } };
const live = () => cloud.get('users/u/sync/live');
const ringing = (id: string, medicationId?: string) =>
  registerActiveAlarm('u', { id, title: id, originClientId: 'pc', medicationId, taskId: undefined });

beforeEach(() => {
  cloud.reset();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

it('registers a ringing alarm that has no task ids', async () => {
  expect(await ringing('water_1')).toBe(true);
  expect(alarm('water_1')).toMatchObject({ status: 'ringing' });
});

it('publishes the sync signal of a trigger with no block id', async () => {
  expect(await broadcastAlertTrigger('u', 'pc', { alertId: 'water_1', title: 'ماء' })).toBe(true);
  expect(user().syncSignal).toMatchObject({ scope: 'alarm_trigger' });
});

it('publishes a dismissal that carries no occurrence key', async () => {
  const extra = { blockId: 'b1', alertId: 'b1', occurrenceKey: undefined };
  expect(await broadcastAlertDismiss('u', 'pc', 'b1', 'block_completed', extra)).toBe(true);
  expect(live()).toMatchObject({ status: 'dismissed', alertId: 'b1' });
  expect(user().syncSignal).toMatchObject({ scope: 'alarm_dismiss' });
});

it('publishes a live signal whose packet has no undo snapshot', async () => {
  const packet = { undoSnapshot: undefined, extra: { id: 'x' } };
  expect(await emitCloudLiveSignal('u', { type: 'tasks', clientId: 'pc', extra: packet } as never)).toBe(true);
  expect(live()).toMatchObject({ type: 'tasks' });
});

it('dismissing a block leaves a ringing medication dose alone', async () => {
  await ringing('b1');
  await ringing('med_card', 'm1');
  await broadcastAlertDismiss('u', 'pc', 'b1', 'block_completed', { blockId: 'b1' });
  expect(alarm('b1')).toMatchObject({ status: 'dismissed' });
  expect(alarm('med_card')).toMatchObject({ status: 'ringing' });
});

it('stop everything still dismisses a ringing dose', async () => {
  await ringing('med_card', 'm1');
  await broadcastAlertDismiss('u', 'pc', 'all', 'dismiss');
  expect(alarm('med_card')).toMatchObject({ status: 'dismissed' });
});

it.each(['dismiss', 'snooze'])('%s on a dose card silences that dose only', async (action) => {
  await ringing('med_card', 'm1');
  await ringing('other_dose', 'm2');
  await broadcastAlertDismiss('u', 'pc', 'med_card', action, { alertId: 'med_card' });
  expect(alarm('med_card')).toMatchObject({ status: 'dismissed' });
  expect(alarm('other_dose')).toMatchObject({ status: 'ringing' });
});
