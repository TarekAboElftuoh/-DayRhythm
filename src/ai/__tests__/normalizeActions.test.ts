import { describe, expect, it } from 'vitest';
import { normalizeActions, normalizeClock } from '../normalizeActions';

describe('normalizeClock', () => {
  it.each([
    ['9:00', '09:00'], ['09:02', '09:00'], ['09:03', '09:05'], ['23:58', '23:55'], ['00:00', '00:00'],
    ['٩:٣٠', '09:30'], ['3:10 م', '15:10'], ['12:00 ص', '00:00'], ['12:30 pm', '12:30'], ['07:15:00', '07:15'],
  ])('reads %s as %s', (raw, expected) => expect(normalizeClock(raw)).toBe(expected));

  it.each([['25:00'], ['24:00'], ['10:60'], ['13:00 م'], ['after lunch'], ['9pm'], [''], [900], [undefined]])(
    'refuses %j', (raw) => expect(normalizeClock(raw)).toBeNull());

  it('keeps the exact minute when snapping is off', () => expect(normalizeClock('15:13', false)).toBe('15:13'));
});

describe('normalizeActions', () => {
  it('drops only the items it cannot trust', () => {
    const { items, dropped } = normalizeActions('calendar', [
      null, 'x', { operation: 'create', title: 5 }, { operation: 'create', title: 'a', startTime24: '25:00' },
      { operation: 'create', title: 'b', dateIso: '2026-02-30' },
      { operation: 'create', title: 'c', startTime24: '9:00', dateIso: '' },
    ]);
    expect(items).toEqual([{ operation: 'create', title: 'c', startTime24: '09:00' }]);
    expect(dropped).toBe(5);
  });

  it('never refuses a delete or complete over a bad time', () => {
    expect(normalizeActions('calendar', [{ operation: 'delete', eventId: 'e', title: 'x', startTime24: '25:00' }]).items)
      .toEqual([{ operation: 'delete', eventId: 'e', title: 'x' }]);
    expect(normalizeActions('task', [{ operation: 'complete', taskId: 't', scheduledTime: 'noon' }]).dropped).toBe(0);
  });

  it('drops anything that touches prayer timing or durations', () => {
    for (const patch of [{ adhanMinutes: 700 }, { prayerDurations: { asr: 1 } }, { extra: { adhanMinutes: 1 } }]) {
      expect(normalizeActions('task', [{ operation: 'update', taskId: 't', title: 'x', ...patch }]))
        .toEqual({ items: [], dropped: 1 });
    }
  });

  it('removes invented ids on create and app-only fields', () => {
    const { items } = normalizeActions('task', [
      { operation: 'create', title: 'x', taskId: 'made-up', restore: { id: 'y' }, clientEventId: 'z' },
    ]);
    expect(items).toEqual([{ operation: 'create', title: 'x' }]);
  });

  it('collapses repeats whatever the key order, and edits of a deleted item', () => {
    const { items, dropped } = normalizeActions('task', [
      { operation: 'delete', taskId: 't1', title: 'أ' },
      { title: 'أ', taskId: 't1', operation: 'delete' },
      { operation: 'update', taskId: 't1', title: 'أ', scheduledTime: '10:00' },
      { operation: 'create', title: 'ب', scheduledTime: '10:01' },
      { operation: 'create', title: 'ب', scheduledTime: '10:00' },
    ]);
    expect(items.map((item) => item.operation)).toEqual(['delete', 'create']);
    expect(dropped).toBe(0);
  });

  it('does not toggle a habit twice but keeps two logged sessions', () => {
    const toggle = { operation: 'toggle_today', habitId: 'h', title: 'قراءة' };
    expect(normalizeActions('habit', [toggle, toggle]).items).toHaveLength(1);
    const session = { operation: 'log_session', name: 'رسم' };
    expect(normalizeActions('creative', [session, session]).items).toHaveLength(2);
  });

  it('keeps dose anchors on their snapped times and mark_taken on the stored one', () => {
    const [added] = normalizeActions('medication', [{
      operation: 'add', name: 'm', times24: ['8:01', '08:00', '20:00'], doseAnchors: [{ time24: '8:01', ref: 'wake' }],
    }]).items;
    expect(added).toMatchObject({ times24: ['08:00', '20:00'], doseAnchors: [{ time24: '08:00', ref: 'wake' }] });
    expect(normalizeActions('medication', [{ operation: 'mark_taken', name: 'm', time24: '08:07' }]).items[0])
      .toMatchObject({ time24: '08:07' });
  });

  it('pads but never snaps a medication update, so stored dose keys survive', () => {
    const [update] = normalizeActions('medication', [{
      operation: 'update', name: 'm', medicationId: 'med', times24: ['8:07'], doseAnchors: { '8:07': { ref: 'wake' } },
    }]).items;
    expect(update).toMatchObject({ medicationId: 'med', times24: ['08:07'], doseAnchors: { '08:07': { ref: 'wake' } } });
  });

  it.each([['medication', 'medicationId'], ['habit', 'habitId'], ['creative', 'activityId']] as const)(
    'removes an invented id from a new %s', (kind, idField) => {
      expect(normalizeActions(kind, [{ operation: 'add', name: 'n', title: 'n', [idField]: 'saved' }]).items[0])
        .not.toHaveProperty(idField);
    });

  it('refuses a calendar move that names a time but no day', () => {
    for (const operation of ['update', 'shift']) {
      expect(normalizeActions('calendar', [{ operation, eventId: 'e', title: 'x', startTime24: '15:00' }]).dropped).toBe(1);
    }
    expect(normalizeActions('calendar', [{ operation: 'update', eventId: 'e', title: 'اسم جديد' }]).dropped).toBe(0);
  });

  it('keeps the empty value that clears a hobby time', () => {
    expect(normalizeActions('creative', [{ operation: 'update', name: 'n', scheduledTime24: '' }]).items[0])
      .toHaveProperty('scheduledTime24', '');
  });
});
