import type { TaskPriority } from './dayTask';

export const MAX_QUICK_CAPTURE_CHARS = 200;
export const DEFAULT_CAPTURE_HOTKEY = 'Ctrl+Shift+Space';

export type QuickActionSource =
  | 'qs_tile'
  | 'shortcut'
  | 'share'
  | 'widget'
  | 'overlay'
  | 'hotkey'
  | 'native_alert';

export type WaveTwoQuickActionKind =
  | 'capture_task'
  | 'water_add'
  | 'med_confirm'
  | 'focus_toggle'
  | 'quiet_toggle';

export type WaveTwoQuickAction =
  | {
      actionId: string;
      kind: 'capture_task';
      /** Plain text, trimmed, <= 200 chars; links stay text and are never opened. */
      text: string;
      source: QuickActionSource;
      timestampMs: number;
      priority?: TaskPriority;
      durationMin?: number;
      /** Alias for `durationMin` emitted by overlay/shortcut/Windows bridges. */
      durationMinutes?: number;
      dueDate?: string;
    }
  | {
      actionId: string;
      kind: 'water_add';
      source?: QuickActionSource;
      cups?: number;
      dateKey?: string;
      waterOpId?: string;
      timestampMs: number;
    }
  | {
      actionId: string;
      kind: 'med_confirm';
      source?: QuickActionSource;
      medicationId?: string;
      doseTime24?: string;
      occurrenceKey?: string;
      undo?: boolean;
      /** Actual tap epoch ms; falls back to `timestampMs` when omitted. */
      tappedAtMs?: number;
      /**
       * Earliest safe epoch ms for this dose (`1B2` safety).
       * Locked rule: when `!undo && earliestSafeDoseAtMs > 0 && tappedAtMs < earliestSafeDoseAtMs`,
       * MUST NOT silently log — route to explicit early-dose confirmation in the app.
       * When absent, null, or `<= 0`, log immediately with `tappedAtMs`.
       */
      earliestSafeDoseAtMs?: number | null;
      timestampMs: number;
    }
  | {
      actionId: string;
      kind: 'focus_toggle';
      source?: QuickActionSource;
      sessionId?: string;
      timestampMs: number;
    }
  | {
      actionId: string;
      kind: 'quiet_toggle';
      source?: QuickActionSource;
      enabled?: boolean;
      minutes?: number;
      timestampMs: number;
    };

export type WindowsPresenceState = 'active' | 'idle' | 'locked' | 'presenting';

export interface WindowsPresenceEvent {
  type: 'presence-state';
  state: WindowsPresenceState;
  idleSinceMs: number | null;
  locked: boolean;
  presenting: boolean;
  timestampMs: number;
}

export type HotkeySlot = 'capture' | 'water' | 'focus' | 'shieldSnooze';
export type HotkeyRegistrationState = 'registered' | 'already_in_use' | 'unassigned';

export interface WindowsHotkeyConfig {
  capture: string;
  water?: string;
  focus?: string;
  shieldSnooze?: string;
}

export interface WindowsHotkeySetMessage {
  type: 'set-hotkeys';
  hotkeys: WindowsHotkeyConfig;
}

export interface WindowsHotkeyStatusEntry {
  slot: HotkeySlot;
  combo: string;
  status: HotkeyRegistrationState;
  holder?: string;
}

export interface WindowsHotkeyStatusEvent {
  type: 'hotkey-status';
  entries: WindowsHotkeyStatusEntry[];
  updatedAtMs: number;
}

export interface DarkRoomAdaptationConfig {
  enabled: boolean;
  luxThreshold?: number;
  dimFactor?: number;
  applyToShield?: boolean;
  applyToAlarm?: boolean;
}

export interface ScreenShieldCapability {
  canDimHardware: boolean;
  canWriteSystemSettings: boolean;
  canDrawOverlay: boolean;
  hdrBypassSupported: boolean;
  darkRoomAdaptive: boolean;
  brightnessMethod: 'hardware' | 'software' | 'none' | string;
}

export interface WidgetHydrationSummary {
  count: number;
  goal: number;
  dateIso: string;
}

export interface WidgetNextDoseSummary {
  medicationId: string;
  name: string;
  doseTime24: string;
  time12h: string;
  occurrenceKey: string;
  earliestSafeDoseAtMs: number | null;
  remainingDoses: number;
  taken: boolean;
  canUndo: boolean;
}

export interface QuickOverlayChip {
  id: string;
  kind: 'priority' | 'duration' | 'date';
  label: string;
  value: string;
}

export interface QuickOverlayPayload {
  waterCount: number;
  waterGoal: number;
  nextDose: WidgetNextDoseSummary | null;
  chips: QuickOverlayChip[];
  defaultPriority: TaskPriority;
  updatedAtMs: number;
}

/** Acknowledgement posted back to Windows WebView2 so it removes the saved pending capture draft. */
export interface WindowsQuickCaptureAckMessage {
  type: 'quick-capture-ack';
  actionId: string;
}

/** Detail dispatched when a widget/shortcut `med_confirm` tap precedes `earliestSafeDoseAtMs`. */
export interface MedConfirmEarlyPromptDetail {
  actionId: string;
  medicationId?: string;
  doseTime24?: string;
  occurrenceKey?: string;
  tappedAtMs: number;
  earliestSafeDoseAtMs: number;
  source?: QuickActionSource;
}
