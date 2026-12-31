import { readAutoSunThemeEnabled } from '../app/autoSunThemeStore';
import { MIN_FOCUS_BLOCK_MIN } from '../engines/focus/focusBlocks';
import { loadRolloverMode } from '../utils/rolloverMode';
import { currentWater } from './localReadState';
import type { ReadToolContext } from './readTools';

/** What is happening right now: the source of the keys and ids the runtime tools need. */
export function readLiveStatus(_args: Record<string, unknown>, { payload, now }: ReadToolContext) {
  const day = payload.localReadState?.day;
  if (!day?.runtime) return { error: 'Live status is unavailable' };
  const { activeAlert, pomodoro, shield, rituals, focusBlocks } = day.runtime;
  return {
    activeAlert: activeAlert ?? null,
    focus: pomodoro
      ? {
          running: pomodoro.isRunning,
          phase: pomodoro.focusSession?.phase ?? 'idle',
          title: pomodoro.focusSession?.title,
          remainingSeconds: pomodoro.remainingSeconds,
        }
      : null,
    // Auto-start only runs blocks long enough for a focus session.
    focusBlocks: (focusBlocks ?? []).map((b) => ({ ...b, canAutoStart: b.durationMin >= MIN_FOCUS_BLOCK_MIN })),
    screenShield: shield ? { enabled: shield.enabled, snoozed: shield.snoozeUntilEpochMs > now.getTime() } : null,
    rituals: (rituals ?? []).map((r) => ({
      id: r.id, title: r.titleAr, intervalDays: r.intervalDays, lastCompleted: r.lastCompletedIso,
      postponedUntil: r.postponedUntilIso,
    })),
    water: currentWater(day, now),
    autoSunTheme: readAutoSunThemeEnabled(),
    taskRolloverMode: loadRolloverMode(),
    alertSliderEnabled: day.runtime.alertSliderEnabled ?? null,
    doseIntervals: (payload.localReadState?.medications ?? [])
      .filter((m) => m.minimumDoseIntervalMinutes)
      .map((m) => ({ id: m.id, name: m.name, minimumDoseIntervalMinutes: m.minimumDoseIntervalMinutes })),
  };
}
