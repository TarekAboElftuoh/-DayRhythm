import type { SplitPanel } from './useScheduleSplit';

export function scheduleHeaderModel(
  canSplit: boolean, panel: SplitPanel, mode: 'schedule' | 'tasks', calendarConnected: boolean,
) {
  const splitOpen = canSplit && panel === 'open';
  const addEvent = calendarConnected && (splitOpen || mode === 'schedule');
  return { splitOpen, addEvent, showTaskShortcut: splitOpen && addEvent };
}
