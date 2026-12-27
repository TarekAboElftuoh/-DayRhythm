import { durationForward, wrap1440 } from '../rhythm/constants';
import { ceilToCupStep, freeCupSteps, isMinuteInBlockedWindows, LAST_CUP_MIN, PRE_ADHAN_BLOCK_MIN } from './prayerAwareScheduler';
import type { MinuteWindow, PrayerBlockedWindow } from './prayerAwareScheduler';

export interface CupStep {
  minute: number;
  penalty: number;
}

export function normalizeWake(dayStartMin: number, fajr: number): number {
  return dayStartMin - fajr > 720 ? dayStartMin - 1440 : dayStartMin;
}

export function cupGaps(cupSizeMl = 250): number[] {
  const size = Number.isFinite(cupSizeMl) && cupSizeMl > 0 ? cupSizeMl : 250;
  // Minimum pace between cups: prefer a 500 ml/h pace, never faster than 600 ml/h (was 800).
  return [...new Set([Math.max(5, ceilToCupStep(60 * size / 500)), Math.max(5, ceilToCupStep(60 * size / 600))])];
}

function adhanMinute(window: PrayerBlockedWindow): number {
  return wrap1440(window.startMin + PRE_ADHAN_BLOCK_MIN);
}

export function ishaWindow(window: PrayerBlockedWindow, maghrib: number): MinuteWindow {
  const adhan = adhanMinute(window);
  const startMin = (adhan < 720 && adhan < maghrib ? adhan + 1440 : adhan) - PRE_ADHAN_BLOCK_MIN;
  return { startMin, endMin: startMin + durationForward(window.startMin, window.endMin) };
}

export interface PreviousIsha {
  window: PrayerBlockedWindow;
  maghrib: number;
}

export function hydrationRules(
  prayers: readonly PrayerBlockedWindow[],
  sleep: readonly MinuteWindow[],
  maghrib: number,
  previousIsha?: PreviousIsha,
) {
  const sleepBlocks = sleep.map((window) => {
    const length = durationForward(window.startMin, window.endMin) + 1;
    const dryMin = length >= 40 ? Math.min(60, Math.floor(length / 2)) : 0;
    return { startMin: wrap1440(window.startMin - dryMin), endMin: window.endMin };
  });
  const isha = prayers.find((window) => window.prayerId === 'isha');
  const eveningIsha = isha && ishaWindow(isha, maghrib);
  const previous = previousIsha ? ishaWindow(previousIsha.window, previousIsha.maghrib) : eveningIsha;
  const ishaBlocks = [eveningIsha, previous && { startMin: previous.startMin - 1440, endMin: previous.endMin - 1440 }]
    .filter((window) => window !== undefined);
  const otherPrayers = prayers.filter((window) => window.prayerId !== 'isha');
  const adhans = otherPrayers.map(adhanMinute);
  const ishaAdhans = ishaBlocks.map((window) => window.startMin + PRE_ADHAN_BLOCK_MIN);
  const blocked = [...otherPrayers, ...sleepBlocks];
  const inIsha = (minute: number) => ishaBlocks.some(({ startMin, endMin }) => minute >= startMin && minute <= endMin);

  function steps(start: number, end: number, exempt = false): CupStep[] {
    return freeCupSteps(start, end, blocked).flatMap((minute) => {
      if (inIsha(minute)) return [];
      const lead = exempt ? Infinity : Math.min(
        ...adhans.map((adhan) => durationForward(minute, adhan)),
        ...ishaAdhans.filter((adhan) => adhan >= minute).map((adhan) => adhan - minute),
      );
      if (lead < 5) return [];
      const penalty = lead >= 30 ? 0 : lead >= 20 ? 25 : lead >= 15 ? 50 : 100;
      return [{ minute, penalty }];
    });
  }

  // The Maghrib reminder covers the exact break-fast minute inside its own prayer window.
  const canBreakFast = maghrib >= 0 && maghrib <= LAST_CUP_MIN && !inIsha(maghrib)
    && !isMinuteInBlockedWindows(maghrib, [...sleepBlocks, ...otherPrayers.filter((p) => p.prayerId !== 'maghrib')]);
  return { steps, canBreakFast };
}
