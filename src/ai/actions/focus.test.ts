import { describe, expect, it, vi } from 'vitest';
import type { ActiveSanctuaryState, PomodoroState } from '../../types/dayrhythm';
import { executeFocusActions } from './focus';

function setup(pomodoro: Partial<PomodoroState> = {}, sanctuary = 'none') {
  const controller = { blocks: [], startFocus: vi.fn(), toggleRun: vi.fn(), extend5: vi.fn(), completeFocus: vi.fn() };
  const deps = {
    controller: () => controller,
    pomodoro: () => ({ isRunning: false, ...pomodoro }) as PomodoroState,
    sanctuary: () => ({ type: sanctuary, labelAr: 'الصلاة' }) as ActiveSanctuaryState,
  };
  return { controller, deps };
}

describe('focus actions', () => {
  it('starts a free session', () => {
    const { controller, deps } = setup();
    executeFocusActions([{ operation: 'start', minutes: 40 }], deps);
    expect(controller.startFocus).toHaveBeenCalledWith(null, 40);
  });
  it('refuses inside a blocking sanctuary and on impossible states', () => {
    const blocked = setup({}, 'prayer');
    expect(() => executeFocusActions([{ operation: 'start', minutes: 25 }], blocked.deps)).toThrow();
    const idle = setup();
    for (const operation of ['pause', 'resume', 'extend5', 'finish']) {
      expect(() => executeFocusActions([{ operation }], idle.deps)).toThrow();
    }
    expect(() => executeFocusActions([{ operation: 'start', minutes: 25, blockId: 'x' }], idle.deps)).toThrow();
    expect(() => executeFocusActions([{ operation: 'start', minutes: 200 }], idle.deps)).toThrow();
    expect(blocked.controller.startFocus).not.toHaveBeenCalled();
    expect(idle.controller.toggleRun).not.toHaveBeenCalled();
  });
});
