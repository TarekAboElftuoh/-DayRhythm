import type { DynamicHabitAnchor, HabitSunSessions } from '../../types/dayrhythm';

export type SunAnchor = Extract<DynamicHabitAnchor, 'sun-morning' | 'sun-noon' | 'sun-evening'>;

export const SUN_ANCHOR_SESSION: Record<SunAnchor, 'morning' | 'noon' | 'evening'> = {
  'sun-morning': 'morning',
  'sun-noon': 'noon',
  'sun-evening': 'evening',
};

/**
 * VISUAL ONLY (HabitRadialDial): morning/noon sun magnets coincide with sunrise-light / after-dhuhr,
 * so the dial draws them this far later. Alarm time is never shifted by it.
 */
export const SUN_DIAL_VISUAL_OFFSET = 25;

/** Dial position of an anchor's magnet: the real ideal minute, nudged apart only for morning/noon sun. */
export function getDialMagnetMin(anchor: DynamicHabitAnchor, idealMin: number): number {
  return anchor === 'sun-morning' || anchor === 'sun-noon' ? idealMin + SUN_DIAL_VISUAL_OFFSET : idealMin;
}

export function isSunAnchor(anchor: DynamicHabitAnchor | undefined | null): anchor is SunAnchor {
  return anchor === 'sun-morning' || anchor === 'sun-noon' || anchor === 'sun-evening';
}

export type SunEndAnchor = Extract<DynamicHabitAnchor, 'sun-morning-end' | 'sun-noon-end' | 'sun-evening-end'>;

/** End anchor → its start anchor (same sun session). */
export const SUN_END_TO_START: Record<SunEndAnchor, SunAnchor> = {
  'sun-morning-end': 'sun-morning',
  'sun-noon-end': 'sun-noon',
  'sun-evening-end': 'sun-evening',
};

export function isSunEndAnchor(anchor: DynamicHabitAnchor | undefined | null): anchor is SunEndAnchor {
  return anchor === 'sun-morning-end' || anchor === 'sun-noon-end' || anchor === 'sun-evening-end';
}

export interface SunAnchorContext {
  sunrise: number;
  dhuhr: number;
  asr: number;
  maghrib: number;
  preBuffer: number;
  postBuffer: number;
  /** Real per-prayer window ends; fall back to adhan + postBuffer. */
  dhuhrEnd?: number;
  asrEnd?: number;
  sun?: HabitSunSessions;
}

/**
 * Window for a sun-session anchor. Sessions are optional: without them the defaults mirror
 * computeDailySunlightSessions. sun-noon always starts after Dhuhr + silence period (the noon
 * session itself starts AT Dhuhr, which would falsely collide with the prayer block).
 */
export function getSunAnchorWindow(
  anchor: SunAnchor | SunEndAnchor,
  c: SunAnchorContext
): { start: number; end: number; ideal: number; preferEnd: boolean } {
  if (isSunEndAnchor(anchor)) {
    const w = getSunAnchorWindow(SUN_END_TO_START[anchor], c);
    // Free time runs from the window end to the guard before the next prayer (none left after the sunset window).
    const nextPrayer = anchor === 'sun-morning-end' ? c.dhuhr : anchor === 'sun-noon-end' ? c.asr : c.maghrib;
    return { start: w.end, end: Math.max(w.end + 5, nextPrayer - c.preBuffer), ideal: w.end, preferEnd: false };
  }
  const s = c.sun?.find((x) => x.id === SUN_ANCHOR_SESSION[anchor]);
  let start: number;
  let end: number;
  switch (anchor) {
    case 'sun-morning':
      end = Math.min(s?.windowEndMinutes ?? c.sunrise + 75, c.dhuhr - c.preBuffer);
      start = s?.startMinutes ?? c.sunrise + 15;
      break;
    case 'sun-noon':
      end = Math.min(s?.windowEndMinutes ?? c.dhuhr + 180, c.asr - c.preBuffer);
      start = Math.max(s?.startMinutes ?? c.dhuhr, c.dhuhrEnd ?? c.dhuhr + c.postBuffer);
      break;
    case 'sun-evening':
      end = Math.min(s?.windowEndMinutes ?? c.maghrib - 5, c.maghrib - c.preBuffer);
      start = Math.max(s?.startMinutes ?? c.maghrib - 35, c.asrEnd ?? c.asr + c.postBuffer);
      break;
  }
  start = Math.min(start, end - 5);
  return { start, end, ideal: start, preferEnd: false };
}

/** Offline fused description: habit title merged with the sun session's benefit. */
export function buildFallbackFusedDescription(title: string, anchor: SunAnchor): string {
  const when: Record<SunAnchor, string> = {
    'sun-morning': 'مع شمس الصباح الهادئة تنظّم ساعتك البيولوجية',
    'sun-noon': 'مع شمس الظهيرة تدعم فيتامين د (بحذر وبعد انتهاء صلاة الظهر)',
    'sun-evening': 'مع شمس الغروب اللطيفة تهدّئ جسمك قبل الليل',
  };
  const t = title.trim() || 'عادتك';
  return `${t} ${when[anchor]}.`;
}
