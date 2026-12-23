import type { PeriodicRitualStatus, PomodoroState } from './plan';

export type HydrationActionProposal =
  | { operation: 'add_cups'; cups: number; dateIso?: string }
  | { operation: 'undo_last' }
  | { operation: 'set_slot'; slotIndex: number; done: boolean };

export type FocusActionProposal =
  | { operation: 'start'; minutes: number; blockId?: string }
  | { operation: 'pause' | 'resume' | 'extend5' | 'finish' };

export type AlarmActionProposal =
  | { operation: 'complete_active' | 'dismiss_active'; occurrenceKey: string }
  | { operation: 'snooze_active'; occurrenceKey: string; minutes: 5 | 10 | 15 }
  | { operation: 'dismiss_all' };

export type ShieldActionProposal =
  | { operation: 'enable' | 'disable' | 'clear_snooze' }
  | { operation: 'snooze'; minutes: number };

export type RitualActionProposal =
  | { operation: 'mark_done'; ritualId: PeriodicRitualStatus['id'] }
  | { operation: 'postpone'; ritualId: PeriodicRitualStatus['id']; days: number };

export interface AiRuntimeActionLists {
  hydrationActions: HydrationActionProposal[];
  focusActions: FocusActionProposal[];
  alarmActions: AlarmActionProposal[];
  shieldActions: ShieldActionProposal[];
  ritualActions: RitualActionProposal[];
}

export type AiRuntimeActions = {
  [K in keyof AiRuntimeActionLists]?: (actions: AiRuntimeActionLists[K]) => void | Promise<void>;
};

export interface AiRuntimeState {
  activeAlert?: { occurrenceKey: string; title: string };
  pomodoro?: PomodoroState;
  shield?: { enabled: boolean; snoozeUntilEpochMs: number };
  alertSliderEnabled?: boolean;
  rituals?: PeriodicRitualStatus[];
  focusBlocks?: Array<{ blockId: string; title: string; durationMin: number }>;
}

/** Phase 2 day and app commands. Kept out of AiRuntimeActionLists until their executors exist. */
export type DayActionProposal =
  | { operation: 'shift_day'; minutes: number; overflow: 'tray' | 'tomorrow' }
  | { operation: 'auto_place'; itemIds?: string[] }
  | { operation: 'move_item'; itemId: string; time24: string; durationMin?: number }
  | { operation: 'complete_block' | 'delete_block' | 'restore_block'; blockId: string }
  | { operation: 'undo_last' };

export type AppCommandProposal =
  | { operation: 'refresh_gps' | 'backup_now' | 'refresh_workspace' | 'export_backup' | 'check_update' | 'ring_phone' | 'clear_silent_inbox' }
  | { operation: 'open_screen'; screen: string };

export type FocusResetAction = { operation: 'reset' };

export type PcGrayscaleAction = { operation: 'set_pc_grayscale'; enabled: boolean };
