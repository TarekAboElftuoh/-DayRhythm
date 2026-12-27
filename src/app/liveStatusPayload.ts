import type { FocusSession } from '../types/dayrhythm';
import type { AndroidLiveStatusFocusFields, NativeFocusAction } from '../services/nativeBridgeTypes';
import { buildFocusQuickActions } from '../engines/focus/focusNativeActions';

export interface AndroidLiveStatusPayload extends AndroidLiveStatusFocusFields {
  emoji: string;
  title: string;
  countdown: string;
  statusLabel: string;
  kind: string;
  targetEpochMs: number;
  liveAlertsEnabled: boolean;
  liveAlertsLeadMinutes: number;
  liveAlertsAlwaysOn: boolean;
  liveAlertsShowCharging: boolean;
  persistentCountdownNotif: boolean;
  description: string;
  clockLabel: string;
  nextUpSummary: string;
  hydrationProgress: string;
  scheduleEmoji: string;
  scheduleTitle: string;
  scheduleStatusLabel: string;
  scheduleDescription: string;
  scheduleClockLabel: string;
  scheduleTargetEpochMs: number;
  scheduleNextUpSummary: string;
  focusSession: FocusSession | null;
  focusActions: NativeFocusAction[];
}

export type AndroidLiveStatusPayloadInput = Omit<AndroidLiveStatusPayload, 'focusActions'>;

export function buildAndroidLiveStatusPayload(
  input: AndroidLiveStatusPayloadInput
): AndroidLiveStatusPayload {
  const focusSession = input.focusSession ?? null;
  return {
    ...input,
    focusSession,
    focusActions: buildFocusQuickActions(focusSession),
  };
}

export function buildLiveStatusDedupKey(p: AndroidLiveStatusPayload): string {
  const f = p.focusSession;
  const focusKey = f
    ? `${f.id}:${f.phase}:${f.block?.blockId ?? ''}:${f.block?.dateKey ?? ''}:${f.title}:${f.plannedMinutes}:${f.elapsedMinutes}:${f.endsAtMs ?? 'null'}`
    : '';
  return [
    p.emoji, p.title, p.statusLabel, p.kind, p.targetEpochMs,
    p.liveAlertsEnabled, p.liveAlertsLeadMinutes, p.liveAlertsAlwaysOn,
    p.liveAlertsShowCharging, p.persistentCountdownNotif, p.clockLabel,
    p.nextUpSummary, p.description, p.scheduleEmoji, p.scheduleTitle,
    p.scheduleStatusLabel, p.scheduleClockLabel, p.scheduleTargetEpochMs,
    p.hydrationProgress, p.scheduleNextUpSummary, focusKey,
  ].join('|');
}
