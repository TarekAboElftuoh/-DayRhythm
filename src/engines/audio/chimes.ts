import { ActiveSanctuaryState } from '../../types/dayrhythm';
import { vibrateAlertCue } from '../../services/hapticBridge';
import { playTaskSignature } from './tones';
import { getCtx, audioState, stopSmartChargeCompleteAlert } from './state';
import { playFamilyBurst, scheduleTone } from './tones';

export function playSoftChime(
  type: 'focus_done' | 'break_done' | 'alarm_pulse',
  sanctuary?: ActiveSanctuaryState
): void {
  if (type === 'focus_done') {
    playTaskSignature('focus_work', { sanctuary, repeatCount: 1 });
  } else if (type === 'break_done') {
    playTaskSignature('walk_health', { sanctuary, repeatCount: 1 });
  } else {
    playTaskSignature('prayer', { sanctuary, repeatCount: 2 });
  }
}

/**
 * Gentle Web Audio chimes for daily sunlight exposure cues and completion.
 */
export function playSunlightChime(
  type: 'morning' | 'noon' | 'evening' | 'end'
): boolean {
  const ctx = getCtx();
  if (!ctx) return false;

  const playNotes = () => {
    if (type === 'morning') {
      playFamilyBurst(ctx, 'sunrise');
    } else if (type === 'noon') {
      playFamilyBurst(ctx, 'noon_sun');
    } else if (type === 'evening') {
      playFamilyBurst(ctx, 'sunset');
    } else {
      // Gentle completion two-note bell (E5 -> A5)
      scheduleTone(ctx, 659.25, 0.0, 0.28, 'sine', 0.1);
      scheduleTone(ctx, 880.0, 0.15, 0.5, 'sine', 0.11);
    }
  };

  if (ctx.state === 'running') {
    playNotes();
  } else if (ctx.state === 'suspended') {
    void ctx
      .resume()
      .then(() => {
        if (ctx.state === 'running') playNotes();
      })
      .catch(() => {});
  }

  return true;
}

/**
 * Distinct crystalline ascending harmonic signature exclusively for
 * "Smart Charge Complete" (90% phone battery reached).
 */
export function playBatteryFullSignature(): boolean {
  const ctx = getCtx();
  if (!ctx) return false;
  const playChime = () => playFamilyBurst(ctx, 'charge');
  if (ctx.state === 'running') {
    playChime();
  } else if (ctx.state === 'suspended') {
    void ctx
      .resume()
      .then(() => {
        if (ctx.state === 'running') playChime();
      })
      .catch(() => {});
  }
  return true;
}

export function startSmartChargeCompleteAlert(options?: {
  sanctuary?: ActiveSanctuaryState;
  keepRingingUntilUnplugged?: boolean;
  onCycleRestart?: () => void;
  onAutoStop?: () => void;
}): { playedAudio: boolean; suppressedBySanctuary: boolean } {
  stopSmartChargeCompleteAlert();

  const sanctuary = options?.sanctuary;
  if (sanctuary && sanctuary.type !== 'none') {
    if (sanctuary.vibrateOnly) {
      vibrateAlertCue([120, 80, 120], 'heavy');
    }
    return { playedAudio: false, suppressedBySanctuary: true };
  }

  let played = false;
  if (typeof window === 'undefined') {
    played = playBatteryFullSignature();
    return { playedAudio: played, suppressedBySanctuary: false };
  }

  // Loop protocol: ring cleanly for 1 minute -> pause silently for 5 minutes -> ring for 1 minute until unplugged.
  const runOneMinuteBurst = () => {
    if (audioState.batteryAlertInterval !== null) {
      window.clearInterval(audioState.batteryAlertInterval);
      audioState.batteryAlertInterval = null;
    }
    if (audioState.batteryAlertSafetyTimeout !== null) {
      window.clearTimeout(audioState.batteryAlertSafetyTimeout);
      audioState.batteryAlertSafetyTimeout = null;
    }
    playBatteryFullSignature();
    audioState.batteryAlertInterval = window.setInterval(() => {
      playBatteryFullSignature();
    }, 3200);

    audioState.batteryAlertSafetyTimeout = window.setTimeout(() => {
      if (audioState.batteryAlertInterval !== null) {
        window.clearInterval(audioState.batteryAlertInterval);
        audioState.batteryAlertInterval = null;
      }
      audioState.batteryAlertSafetyTimeout = null;
      if (options?.keepRingingUntilUnplugged) {
        // Wait 5 minutes quietly, then re-ring for another minute
        audioState.batteryAlertCycleTimeout = window.setTimeout(() => {
          audioState.batteryAlertCycleTimeout = null;
          options?.onCycleRestart?.();
          runOneMinuteBurst();
        }, 5 * 60_000);
      } else {
        options?.onAutoStop?.();
      }
    }, 60_000);
  };

  played = playBatteryFullSignature();
  if (played) {
    // Replace initial double strike cleanly by letting runOneMinuteBurst own timers after first burst
    audioState.batteryAlertInterval = window.setInterval(() => {
      playBatteryFullSignature();
    }, 3200);
    audioState.batteryAlertSafetyTimeout = window.setTimeout(() => {
      if (audioState.batteryAlertInterval !== null) {
        window.clearInterval(audioState.batteryAlertInterval);
        audioState.batteryAlertInterval = null;
      }
      audioState.batteryAlertSafetyTimeout = null;
      if (options?.keepRingingUntilUnplugged) {
        audioState.batteryAlertCycleTimeout = window.setTimeout(() => {
          audioState.batteryAlertCycleTimeout = null;
          options?.onCycleRestart?.();
          runOneMinuteBurst();
        }, 5 * 60_000);
      } else {
        options?.onAutoStop?.();
      }
    }, 60_000);
  }

  return { playedAudio: played, suppressedBySanctuary: false };
}



