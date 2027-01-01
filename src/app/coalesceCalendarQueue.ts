import type { CalendarActionProposal } from '../types/dayrhythm';
import type { QueuedGoogleOp } from '../utils/appHelpers/googleActions';
import { withClientEventIds } from './calendarClientIds';

export interface CalendarQueueOp extends QueuedGoogleOp {
  kind: 'calendar';
  actions: CalendarActionProposal[];
  /** Older entries without this field may already have reached Google. */
  createAttempted?: boolean;
  /** Shared with the other devices, which may write it at any moment: later edits never merge into it. */
  relayed?: true;
}

export function calendarQueueOp(op: QueuedGoogleOp): op is CalendarQueueOp {
  return op.kind === 'calendar' && Array.isArray(op.actions);
}

export const calendarEventKey = (calendarId: string | undefined, id: string | undefined) =>
  JSON.stringify([calendarId || 'primary', id]);

const actionKey = (a: CalendarActionProposal) =>
  calendarEventKey(a.calendarId, a.operation === 'create' ? a.clientEventId : a.eventId);

export function hasQueuedCalendarTarget(queue: QueuedGoogleOp[], actions: CalendarActionProposal[]) {
  const keys = new Set(actions.filter((a) => a.eventId).map(actionKey));
  return queue.some((op) => calendarQueueOp(op) && op.actions.some((a) => keys.has(actionKey(a))));
}

function mergeEdit(previous: CalendarActionProposal, edit: CalendarActionProposal): CalendarActionProposal {
  return {
    ...previous,
    title: edit.preserveTitle ? previous.title : edit.title,
    preserveTitle: edit.preserveTitle ? previous.preserveTitle : undefined,
    description: edit.description ?? previous.description,
    ...(edit.dateIso && edit.startTime24 && {
      dateIso: edit.dateIso, startTime24: edit.startTime24, durationMinutes: edit.durationMinutes,
    }),
  };
}

export function coalesceCalendarQueue(queue: QueuedGoogleOp[], incoming: CalendarQueueOp, inFlightId?: string | null) {
  const added: CalendarQueueOp = { ...incoming, actions: [] };
  let next = [...queue, added];
  for (const action of incoming.actions) {
    const matches = (a: CalendarActionProposal) => Boolean(action.eventId) && actionKey(a) === actionKey(action);
    if (action.operation === 'delete') {
      let cancelledCreate = false;
      let needsRemoteDelete = false;
      next = next.map((op) => {
        if (!calendarQueueOp(op)) return op;
        const create = op.actions.some((a) => a.operation === 'create' && matches(a));
        cancelledCreate ||= create;
        needsRemoteDelete ||= create && op.createAttempted !== false;
        if (op === added) {
          added.actions = added.actions.filter((a) => !matches(a));
          return added;
        }
        return { ...op, actions: op.actions.filter((a) => !matches(a)) };
      });
      if (!cancelledCreate || needsRemoteDelete) added.actions.push(action);
      continue;
    }
    const pending = next.findLast((op): op is CalendarQueueOp => calendarQueueOp(op) &&
      op.id !== inFlightId && !op.relayed && op.actions.some((a) => matches(a) &&
        (a.operation !== 'create' || op.createAttempted === false)));
    const index = pending?.actions.findLastIndex((a) => matches(a)) ?? -1;
    if (!pending || index < 0) added.actions.push(action);
    else if (pending.actions[index].operation !== 'delete') {
      const actions = pending.actions.map((a, i) => i === index ? mergeEdit(a, action) : a);
      if (pending === added) added.actions = actions;
      else next = next.map((op) => op === pending ? { ...pending, actions } : op);
    }
  }
  return next.filter((op) => op.actions.length > 0);
}

// Old placeholder ids encoded the render timestamp and the create's index in its batch.
export function resolveLegacyQueuedTarget(queue: QueuedGoogleOp[], action: CalendarActionProposal) {
  const match = /^queued-(\d+)-(\d+)$/.exec(action.eventId ?? '');
  if (!match) return action;
  const [, timestamp, index] = match;
  const candidates = queue.filter((op): op is CalendarQueueOp => {
    if (!calendarQueueOp(op)) return false;
    const create = op.actions[Number(index)];
    return create?.operation === 'create' && (create.calendarId || 'primary') === (action.calendarId || 'primary') &&
      op.createdAtMs <= Number(timestamp) && Number(timestamp) - op.createdAtMs < 1000;
  }).sort((a, b) => b.createdAtMs - a.createdAtMs);
  const create = candidates[0]?.actions[Number(index)];
  return create?.clientEventId ? { ...action, eventId: create.clientEventId } : action;
}

export function repairLegacyCalendarQueue(queue: QueuedGoogleOp[]) {
  if (!queue.some((op) => calendarQueueOp(op) && op.actions.some((a) => a.eventId?.startsWith('queued-')))) return queue;
  const identified = queue.map((op) => calendarQueueOp(op) ? { ...op, actions: withClientEventIds(op.actions) } : op);
  return identified.reduce<QueuedGoogleOp[]>((next, op) => calendarQueueOp(op)
    ? coalesceCalendarQueue(next, { ...op, actions: op.actions.map((a) => resolveLegacyQueuedTarget(identified, a)) })
    : [...next, op], []);
}
