import type { ActiveSanctuaryState } from '../types/dayrhythm';

/**
 * Unified silence policy. Android mirrors it in SilencePolicy.java: change both together.
 * "Silenced" = silent notification only (no sound, no vibration, no full screen).
 * - Prayer silence: only the prayer call rings.
 * - Meeting full mute: prayer and wake-up ring.
 * - Charge alarm: silenced by prayer silence, any meeting mode and sleep silence.
 * - Sleep silence: every other alert but prayer and wake-up is vibrate-only, never dropped.
 * - Bedtime alert: always vibrate-only, never silenced.
 */
export type AlertRole = 'prayer' | 'wake' | 'bedtime' | 'charge' | 'other';

export type SanctuaryLike = { type: ActiveSanctuaryState['type']; vibrateOnly?: boolean; inSleep?: boolean };

export interface SilenceState {
  inPrayerSilence: boolean;
  meeting: 'off' | 'full' | 'vibrate';
  inSleep: boolean;
}

/**
 * `key` is the alarm id, occurrenceKey or blockId. Suhoor counts as wake-up (the combined alarm is `wake_`).
 * Sunset / red-sun cues are scheduled with kind 'prayer' but are not the adhan.
 */
export function classifyAlertRole(key: string | undefined, kind: string): AlertRole {
  const id = key ?? '';
  if (kind === 'charge' || id.startsWith('charge_')) return 'charge';
  if (id.startsWith('wake_') || id.startsWith('suhoor_')) return 'wake';
  if (/^sleep_(alarm$|bed_|\d{4}-)/.test(id)) return 'bedtime';
  if (id.startsWith('solar_') || id.startsWith('redSun_') || id.startsWith('maghrib_solar_')) return 'other';
  return kind === 'prayer' ? 'prayer' : 'other';
}

export function policySilences(role: AlertRole, state: SilenceState): boolean {
  if (role === 'bedtime') return false;
  if (state.inPrayerSilence) return role !== 'prayer';
  if (role === 'charge') return state.meeting !== 'off' || state.inSleep;
  return !state.inSleep && state.meeting === 'full' && role !== 'prayer' && role !== 'wake';
}

/** No sound, but the phone still vibrates. */
export function policyVibratesOnly(role: AlertRole, state: SilenceState): boolean {
  if (role === 'bedtime') return true;
  return state.inSleep && !state.inPrayerSilence && role === 'other';
}

/** The active sanctuary already ranks prayer over meeting over sleep. */
export function silenceStateOf(sanctuary: SanctuaryLike): SilenceState {
  return {
    inPrayerSilence: sanctuary.type === 'prayer',
    meeting: sanctuary.type !== 'meeting' ? 'off' : sanctuary.vibrateOnly ? 'vibrate' : 'full',
    inSleep: sanctuary.type === 'sleep' || Boolean(sanctuary.inSleep),
  };
}
