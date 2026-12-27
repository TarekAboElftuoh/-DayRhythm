import { describe, expect, it } from 'vitest';
import { scheduleHeaderModel } from './scheduleHeaderModel';

describe('schedule header', () => {
  it('keeps both actions available while split and connected', () => {
    expect(scheduleHeaderModel(true, 'open', 'tasks', true)).toEqual({
      splitOpen: true, addEvent: true, showTaskShortcut: true,
    });
  });

  it.each(['closing', 'closed'] as const)('uses the selected tab immediately when %s', (panel) => {
    expect(scheduleHeaderModel(true, panel, 'tasks', true)).toEqual({
      splitOpen: false, addEvent: false, showTaskShortcut: false,
    });
    expect(scheduleHeaderModel(true, panel, 'schedule', true).addEvent).toBe(true);
  });

  it('ignores a saved desktop preference on narrow screens', () => {
    expect(scheduleHeaderModel(false, 'open', 'tasks', true).splitOpen).toBe(false);
    expect(scheduleHeaderModel(false, 'open', 'tasks', true).addEvent).toBe(false);
  });

  it.each(['open', 'closing', 'closed'] as const)('offers task creation offline when %s', (panel) => {
    expect(scheduleHeaderModel(true, panel, 'schedule', false)).toMatchObject({
      addEvent: false, showTaskShortcut: false,
    });
  });
});
