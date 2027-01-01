import type { CalendarActionProposal } from '../types/dayrhythm';
import { canRenewSilently } from '../services/nativeGoogleToken';
import { isSpircReady, sendEntity } from '../services/spirc/entityBus';
import { readGoogleOfflineQueue, writeGoogleOfflineQueue, type QueuedGoogleOp } from '../utils/appHelpers/googleActions';
import { withClientEventIds } from './calendarClientIds';
import { calendarQueueOp, type CalendarQueueOp } from './coalesceCalendarQueue';
import { isPlainRecord } from './syncBoundaryGuards';

/**
 * Windows and browsers cannot renew the one-hour Google session by themselves, so their calendar edits used to wait
 * on that device alone. They now travel over live sync to the phone, which renews silently and writes them to Google.
 * Every create carries its Google id, so the same event written by both devices stays one event.
 */
const PREFIX = 'gcal_op_';
export const CALENDAR_RELAY_EVENT = 'dayrhythm:calendar-relay';
const OPERATIONS = new Set<unknown>(['create', 'update', 'shift', 'delete']);

const sentThisSession = new Set<string>();
/** Finished edits whose "done" message waits for live sync. */
const finished = new Set<string>();

export const isCalendarRelayId = (settingId: string): boolean => settingId.startsWith(PREFIX);

const isCreate = (a: CalendarActionProposal): boolean => a.operation === 'create';

/** Sends this device's waiting edits to the account. Creates go again after a restart: the phone may have missed them. */
export function relayQueuedCalendar(): void {
  if (!isSpircReady() || canRenewSilently()) return;
  const outgoing: CalendarQueueOp[] = [];
  const queue = readGoogleOfflineQueue().flatMap((op): QueuedGoogleOp[] => {
    if (!calendarQueueOp(op) || sentThisSession.has(op.id)) return [op];
    const hasCreate = op.actions.some(isCreate);
    if (op.relayed && !hasCreate) return [op];
    // One event per entry, so each can be confirmed or cancelled alone.
    const parts = hasCreate && op.actions.length > 1
      ? op.actions.map((a) => ({ ...op, id: `q_${crypto.randomUUID()}`, actions: [a] }))
      : [op];
    // From here on the edit may already be in Google: a later delete has to follow it there.
    // Entries from older versions have no Google id yet.
    const marked = parts.map((part): CalendarQueueOp =>
      ({ ...part, actions: withClientEventIds(part.actions), relayed: true, createAttempted: true }));
    outgoing.push(...marked);
    return marked;
  });
  if (outgoing.length === 0) return;
  writeGoogleOfflineQueue(queue);
  for (const op of outgoing) {
    sentThisSession.add(op.id);
    sendEntity('setting', PREFIX + op.id, { actions: op.actions, createdAtMs: op.createdAtMs });
  }
}

export function sendFinishedRelays(): void {
  if (!isSpircReady()) return;
  for (const id of finished) sendEntity('setting', PREFIX + id, null);
  finished.clear();
}

/** Tells the other devices that shared edits are written or cancelled, so none of them repeats an old one. */
export function finishRelays(before: QueuedGoogleOp[], after: QueuedGoogleOp[]): void {
  const left = new Set(after.map((op) => op.id));
  for (const op of before) if (calendarQueueOp(op) && op.relayed && !left.has(op.id)) finished.add(op.id);
  sendFinishedRelays();
}

function readActions(value: unknown): CalendarActionProposal[] | null {
  const valid = Array.isArray(value) && value.length > 0 && value.every((a: unknown) => isPlainRecord(a) &&
    OPERATIONS.has(a.operation) && typeof a.title === 'string' &&
    typeof (a.operation === 'create' ? a.clientEventId : a.eventId) === 'string');
  return valid ? value as CalendarActionProposal[] : null;
}

/** Stored before it returns: live sync never delivers the same edit again once it is handled. */
export function receiveCalendarRelay(settingId: string, payload: Record<string, unknown>, deleted: boolean): true {
  const id = settingId.slice(PREFIX.length);
  const queue = readGoogleOfflineQueue();
  const known = queue.find((op) => op.id === id);
  let done: CalendarActionProposal[] = [];
  if (deleted) {
    if (!known || !calendarQueueOp(known)) return true;
    writeGoogleOfflineQueue(queue.filter((op) => op.id !== id));
    done = known.actions;
  } else {
    const actions = readActions(payload.actions);
    if (known || !id || !actions || !canRenewSilently()) return true;
    const op: CalendarQueueOp = {
      id, kind: 'calendar', actions, relayed: true, createAttempted: true,
      createdAtMs: typeof payload.createdAtMs === 'number' ? payload.createdAtMs : Date.now(),
    };
    writeGoogleOfflineQueue([...queue, op]);
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(CALENDAR_RELAY_EVENT, { detail: done }));
  return true;
}
