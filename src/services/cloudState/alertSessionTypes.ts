import type { UserSettingsPayload } from './types';

export type AlertSessionStatus = 'idle' | 'ringing' | 'dismissed';

export interface DayRhythmAlertSession {
  status: AlertSessionStatus;
  sessionId: string;
  alertId: string;
  title: string;
  body?: string;
  kind?: string;
  snoozeMinutes?: number;
  blockId?: string;
  occurrenceKey?: string;
  startedAtMs: number;
  dismissedAtMs?: number;
  dismissedBy?: string;
  originClientId: string;
  serverTime?: unknown;
}

export interface LiveSyncSignal {
  opId: string;
  clientId: string;
  timestampMs: number;
  status?: AlertSessionStatus;
  sessionId?: string;
  alertId?: string;
  title?: string;
  body?: string;
  kind?: string;
  snoozeMinutes?: number;
  blockId?: string;
  occurrenceKey?: string;
  startedAtMs?: number;
  dismissedAtMs?: number;
  dismissedBy?: string;
  originClientId?: string;
  type:
    | 'settings_patch'
    | 'alarm_dismiss'
    | 'alarm_trigger'
    | 'water'
    | 'quiet_mode'
    | 'smart_charge'
    | 'theme'
    | 'pomodoro'
    | 'fasting'
    | 'friday'
    | 'habits'
    | 'tasks'
    | 'schedule_blocks'
    | 'life_profile'
    | 'ui_prefs'
    | 'clear_notifications';
  action?: string;
  patch?: Partial<UserSettingsPayload>;
  extra?: Record<string, unknown>;
}
