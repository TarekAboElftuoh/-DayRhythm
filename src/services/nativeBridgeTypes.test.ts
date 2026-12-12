import { expect, it } from 'vitest';
import type {
  AndroidLiveStatusFocusFields, NativeFocusAction, NativeMedicationSafetyFields,
  NativeMedicationTakenActionFields, NativeWidgetHabitFields, WindowsCapsuleFocusFields,
} from './nativeBridgeTypes';

it('serializes focus, medication timestamps, and habit state with the agreed bridge keys', () => {
  const android = { focusSession: {
    id: 'focus_1', block: { blockId: 'blk_1', dateKey: '2026-12-12' }, title: 'Write',
    plannedMinutes: 25, elapsedMinutes: 5, startedAtMs: 1_000, updatedAtMs: 301_000,
    endsAtMs: null, phase: 'paused',
  } } satisfies AndroidLiveStatusFocusFields;
  const windows = { type: 'capsule-state', ...android } satisfies WindowsCapsuleFocusFields;
  const actions = ['focus_pause', 'focus_resume', 'focus_extend_5', 'focus_complete'] satisfies NativeFocusAction['action'][];
  const focusActions = actions.map((action) => ({ action, actionId: `focus_1:${action}`, sessionId: 'focus_1' } satisfies NativeFocusAction));
  const dose = { earliestSafeDoseAtMs: 1_800_000, minimumDoseIntervalMinutes: 240, remainingDoses: 5 } satisfies NativeMedicationSafetyFields;
  const tap = { occurrenceKey: 'med_m1_2026-12-12_480', tappedAtMs: 1_700_000 } satisfies NativeMedicationTakenActionFields;
  const habit = { state: 'paused' } satisfies NativeWidgetHabitFields;
  const json: unknown = JSON.parse(JSON.stringify({ android, windows, focusActions, dose, tap, habit }));
  expect(json).toEqual({ android, windows, focusActions, dose, tap, habit });
  expect(new Set(focusActions.map(({ actionId }) => actionId)).size).toBe(4);
});
