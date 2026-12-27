import type { FocusSession, PhoneBatteryTelemetry } from '../../types/dayrhythm';
import type { NativeFocusAction, WindowsCapsuleFocusFields } from '../../services/nativeBridgeTypes';
import { buildFocusQuickActions } from '../../engines/focus/focusNativeActions';
import { CAPSULE_RADIUS, resolveDigitalClock, type CapsulePrefs, type CapsuleTrackInfo } from './types';

export interface WindowsCapsulePayloadInput {
  nextEmoji: string;
  nextTitle: string;
  statusLabel: string;
  sourceKind: 'calendar' | 'task' | 'water' | 'medication' | 'habit' | 'none';
  countdownText: string;
  isNow: boolean;
  isUrgent: boolean;
  targetEpochMs: number;
  durationSeconds: number;
  calendarTrack?: CapsuleTrackInfo | null;
  taskTrack?: CapsuleTrackInfo | null;
  showPhoneChargingBadge: boolean;
  phoneBattery?: PhoneBatteryTelemetry | null;
  prefs: CapsulePrefs;
  upcomingQueue: CapsuleTrackInfo[];
  focusSession?: FocusSession | null;
  desktopVolume: number;
  nowMs: number;
}

export interface WindowsCapsuleStatePayload extends WindowsCapsuleFocusFields {
  type: 'capsule-state';
  emoji: string;
  title: string;
  statusLabel: string;
  sourceKind: 'calendar' | 'task' | 'water' | 'medication' | 'habit' | 'none';
  countdownText: string;
  isNow: boolean;
  isUrgent: boolean;
  targetEpochMs: number;
  durationSeconds: number;
  hasSecondaryTimer: boolean;
  secondaryEmoji: string;
  secondaryTitle: string;
  secondaryCountdownText: string;
  secondaryTargetEpochMs: number;
  secondaryIsNow: boolean;
  secondaryIsUrgent: boolean;
  phoneBatteryPct: number;
  phoneCharging: boolean;
  phoneChargeLimitPct: number;
  phoneChargeEtaMin: number;
  upcomingQueue: CapsuleTrackInfo[];
  orientation: CapsulePrefs['orientation'];
  size: CapsulePrefs['size'];
  radius: number;
  soundKey: string;
  desktopVolume: number;
  focusSession: FocusSession | null;
  focusActions: NativeFocusAction[];
}

export function buildWindowsCapsuleStatePayload(
  input: WindowsCapsulePayloadInput
): WindowsCapsuleStatePayload {
  const primary = input.calendarTrack ?? {
    emoji: input.nextEmoji,
    title: input.nextTitle,
    statusLabel: input.statusLabel,
    countdownText: input.countdownText,
    isNow: input.isNow,
    isUrgent: input.isUrgent,
    targetEpochMs: input.targetEpochMs,
    durationSeconds: input.durationSeconds,
  };
  const focusSession = input.focusSession ?? null;
  return {
    type: 'capsule-state',
    emoji: primary.emoji,
    title: primary.title,
    statusLabel: primary.statusLabel,
    sourceKind: input.calendarTrack ? 'calendar' : input.sourceKind,
    countdownText: resolveDigitalClock(primary.targetEpochMs, primary.countdownText, input.nowMs),
    isNow: primary.isNow,
    isUrgent: primary.isUrgent,
    targetEpochMs: primary.targetEpochMs,
    durationSeconds: primary.durationSeconds,
    hasSecondaryTimer: Boolean(input.calendarTrack && input.taskTrack),
    secondaryEmoji: input.taskTrack?.emoji ?? '💧',
    secondaryTitle: input.taskTrack?.title ?? '',
    secondaryCountdownText: input.taskTrack
      ? resolveDigitalClock(input.taskTrack.targetEpochMs, input.taskTrack.countdownText, input.nowMs)
      : '',
    secondaryTargetEpochMs: input.taskTrack?.targetEpochMs ?? 0,
    secondaryIsNow: input.taskTrack?.isNow ?? false,
    secondaryIsUrgent: input.taskTrack?.isUrgent ?? false,
    phoneBatteryPct: input.showPhoneChargingBadge && input.phoneBattery ? input.phoneBattery.levelPct : -1,
    phoneCharging: input.showPhoneChargingBadge,
    phoneChargeLimitPct: input.phoneBattery?.chargeLimitPct ?? 90,
    phoneChargeEtaMin:
      input.showPhoneChargingBadge && typeof input.phoneBattery?.chargeTimeRemainingMin === 'number'
        ? input.phoneBattery.chargeTimeRemainingMin
        : -1,
    upcomingQueue: input.upcomingQueue.slice(0, 4).map((item) => ({
      ...item,
      countdownText: resolveDigitalClock(item.targetEpochMs, item.countdownText, input.nowMs),
    })),
    orientation: input.prefs.orientation,
    size: input.prefs.size,
    radius: CAPSULE_RADIUS,
    soundKey: input.prefs.soundKey ?? 'default',
    desktopVolume: input.desktopVolume,
    focusSession,
    focusActions: buildFocusQuickActions(focusSession),
  };
}
