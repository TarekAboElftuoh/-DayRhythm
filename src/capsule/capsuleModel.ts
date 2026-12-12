import { readAutoSunOverride } from '../app/autoSunThemeStore';
import { pickActiveCountdownItem } from '../hooks/useCountdown';
import type { FocusSession } from '../types/rhythm/waveOne';

export const SUN_MODE_KEY = 'dayrhythm_sun_mode_v1';

export interface CapsuleQueueItem {
  emoji: string;
  title: string;
  statusLabel?: string;
  clockLabel?: string;
  countdownText: string;
  isNow: boolean;
  isUrgent: boolean;
  targetEpochMs: number;
  durationSeconds?: number;
}

export interface CapsuleState {
  shimmerEnabled?: boolean;
  emoji: string; title: string; countdownText: string; isNow: boolean; isUrgent: boolean; targetEpochMs: number;
  hasSecondaryTimer: boolean; secondaryEmoji: string; secondaryTitle: string; secondaryCountdownText: string;
  secondaryTargetEpochMs: number; secondaryIsNow: boolean; secondaryIsUrgent: boolean;
  upcomingQueue?: CapsuleQueueItem[];
  focusSession?: FocusSession | null;
  phoneBatteryPct: number; phoneCharging: boolean; phoneChargeLimitPct: number; phoneChargeEtaMin: number;
  orientation: string; size: string; radius?: number; sunMode?: boolean; theme?: 'dark' | 'sun';
}

export function capsuleShellClass(shimmerEnabled?: boolean) {
  return shimmerEnabled === false ? 'dr-capsule-surface' : 'dr-capsule-surface dr-widget-shimmer';
}

export const EMPTY_STATE: CapsuleState = {
  emoji: '📅', title: 'إيقاع اليوم', countdownText: '--:--', isNow: false, isUrgent: false, targetEpochMs: 0,
  hasSecondaryTimer: false, secondaryEmoji: '💧', secondaryTitle: '', secondaryCountdownText: '',
  secondaryTargetEpochMs: 0, secondaryIsNow: false, secondaryIsUrgent: false, upcomingQueue: [],
  phoneBatteryPct: -1, phoneCharging: false, phoneChargeLimitPct: 90, phoneChargeEtaMin: -1,
  orientation: 'horizontal', size: 'md', radius: 16,
};

export function createInitialCapsuleState(search: string, nowMs = Date.now()): CapsuleState {
  if (new URLSearchParams(search).get('demo') !== '1') return EMPTY_STATE;
  return {
    ...EMPTY_STATE,
    emoji: '🕌', title: 'صلاة العصر', targetEpochMs: nowMs + 42 * 60_000,
    hasSecondaryTimer: true, secondaryEmoji: '💧', secondaryTitle: 'كوب مية', secondaryTargetEpochMs: nowMs + 12 * 60_000,
    phoneBatteryPct: 82, phoneCharging: true, phoneChargeEtaMin: 18,
  };
}

export function formatNumericCountdown(remainingMs: number): string {
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) return '00:00';
  const totalSec = Math.ceil(remainingMs / 1000);
  if (totalSec <= 0) return '00:00';
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Smooth clock from targetEpochMs: H:MM:SS when >= 1h, otherwise MM:SS down to 00:00. */
export function liveClock(targetEpochMs: number, fallback: string, baseUrgent: boolean, nowMs: number) {
  if (!targetEpochMs || targetEpochMs <= 0) {
    return { text: !fallback || fallback === 'الآن' ? '00:00' : fallback, urgent: baseUrgent };
  }
  const remMs = Math.max(0, targetEpochMs - nowMs);
  return { text: formatNumericCountdown(remMs), urgent: remMs <= 60_000 };
}

/** Resolves Sun mode: URL ?sun=1|0 -> payload sunMode/theme -> shared WebView2 localStorage. */
export function readCapsuleSunMode(
  state: Pick<CapsuleState, 'sunMode' | 'theme'>,
  search = '',
  nowMs = Date.now(),
): boolean {
  const param = new URLSearchParams(search).get('sun');
  if (param === '1') return true;
  if (param === '0') return false;
  if (typeof state.sunMode === 'boolean') return state.sunMode;
  if (state.theme === 'sun') return true;
  if (state.theme === 'dark') return false;
  const override = readAutoSunOverride(nowMs);
  if (override) return override.sunMode;
  if (typeof window === 'undefined') return false;
  try { return window.localStorage.getItem(SUN_MODE_KEY) === '1'; } catch { return false; }
}

export function resolveCapsuleView(state: CapsuleState, nowMs: number) {
  const activePrimary = pickActiveCountdownItem(
    {
      emoji: state.emoji, title: state.title, countdownText: state.countdownText,
      isNow: state.isNow, isUrgent: state.isUrgent, targetEpochMs: state.targetEpochMs,
    },
    state.upcomingQueue,
    nowMs,
  );
  const primary = liveClock(activePrimary.targetEpochMs, activePrimary.countdownText, activePrimary.isUrgent, nowMs);

  const secondaryCandidate = state.hasSecondaryTimer
    ? pickActiveCountdownItem(
        {
          emoji: state.secondaryEmoji, title: state.secondaryTitle, countdownText: state.secondaryCountdownText,
          isNow: state.secondaryIsNow, isUrgent: state.secondaryIsUrgent, targetEpochMs: state.secondaryTargetEpochMs,
        },
        state.upcomingQueue?.filter((q) => q.targetEpochMs > nowMs && q.targetEpochMs !== activePrimary.targetEpochMs),
        nowMs,
      )
    : null;
  const secondary =
    secondaryCandidate && (secondaryCandidate.targetEpochMs > nowMs || !secondaryCandidate.targetEpochMs)
      ? liveClock(secondaryCandidate.targetEpochMs, secondaryCandidate.countdownText, secondaryCandidate.isUrgent, nowMs)
      : null;

  const showBattery = state.phoneCharging && state.phoneBatteryPct >= 0;
  const batteryFull = showBattery && state.phoneBatteryPct >= state.phoneChargeLimitPct;
  const tooltip = [
    `${activePrimary.emoji} ${activePrimary.title || 'إيقاع اليوم'}`,
    secondary && secondaryCandidate?.title ? `${secondaryCandidate.emoji} ${secondaryCandidate.title}` : '',
    showBattery ? `⚡ بطارية الهاتف ${state.phoneBatteryPct}%` : '',
  ].filter(Boolean).join('\n');

  return { activePrimary, primary, secondaryCandidate, secondary, showBattery, batteryFull, tooltip };
}
