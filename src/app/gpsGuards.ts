import { DEFAULT_LIFE_PROFILE } from '../engines/rhythm/constants';
import type { LifeProfile } from '../types/dayrhythm';
import { getAndroidBridge, getBridgeWindow } from '../services/nativeBridgeTypes';

export const MOBILE_MAX_ACCURACY_M = 150;
export const DESKTOP_MAX_ACCURACY_M = 1000;
export const WATCH_MIN_MOVE_KM = 1;
export const WATCH_MAX_AGE_MS = 120_000;

/** Saved coords count as "precise" once they moved off the built-in profile default. */
export function hasSavedPreciseCoords(lat: number, lng: number): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  const { currentLat, currentLng } = DEFAULT_LIFE_PROFILE;
  return Math.abs(lat - currentLat) > 0.01 || Math.abs(lng - currentLng) > 0.01;
}

/** A GPS fix is precise wherever it lands; IP and zone guesses never are. */
export function hasSavedPreciseLocation(p: Pick<LifeProfile, 'currentLat' | 'currentLng' | 'locationSource'>): boolean {
  if (p.locationSource === 'default') return hasSavedPreciseCoords(p.currentLat, p.currentLng);
  // A profile saved before the field existed is somebody's home, even at the default spot.
  return !p.locationSource || p.locationSource === 'gps';
}

/** Startup GPS: only when the user allows automatic location, or no home is known yet. */
export const wantsStartupFix = (p: Pick<LifeProfile, 'autoLocationSync' | 'currentLat' | 'currentLng' | 'locationSource'>): boolean =>
  p.autoLocationSync || !hasSavedPreciseLocation(p);

export interface FixGuardInput {
  isMobile: boolean;
  /** false for IP-based fixes */
  precise: boolean;
  accuracyM?: number | null;
  hasSavedPrecise: boolean;
}

/** false = keep the saved coordinates untouched. */
export function shouldAcceptFix(i: FixGuardInput): boolean {
  if (!i.hasSavedPrecise) return true;
  const acc = i.accuracyM ?? 0;
  if (i.isMobile) return acc <= MOBILE_MAX_ACCURACY_M;
  return i.precise && acc <= DESKTOP_MAX_ACCURACY_M;
}

export const acceptsStartupFix = (
  home: Pick<LifeProfile, 'currentLat' | 'currentLng' | 'locationSource'>, accuracyM: number
): boolean => shouldAcceptFix({ isMobile: true, precise: true, accuracyM, hasSavedPrecise: hasSavedPreciseLocation(home) });

export type NativeFixResult =
  | { status: 'ok'; lat: number; lng: number; accuracy: number }
  | { status: 'approximate' }
  | { status: 'unavailable' };

/** Native high-precision fix via the Android bridge; 'unavailable' => caller falls back to navigator.geolocation. */
export function requestNativePreciseFix(timeoutMs = 25_000): Promise<NativeFixResult> {
  const bridge = getAndroidBridge();
  const win = getBridgeWindow();
  if (!bridge?.requestPreciseLocation || !win) return Promise.resolve({ status: 'unavailable' });
  return new Promise((resolve) => {
    const prev = win.__onNativeLocationResult;
    const done = (r: NativeFixResult) => {
      clearTimeout(timer);
      win.__onNativeLocationResult = prev;
      resolve(r);
    };
    const timer = setTimeout(() => done({ status: 'unavailable' }), timeoutMs);
    win.__onNativeLocationResult = (json: string) => {
      try {
        const r = JSON.parse(json) as { ok?: boolean; lat?: number; lng?: number; accuracy?: number; error?: string };
        if (r.error === 'APPROXIMATE_ONLY') return done({ status: 'approximate' });
        if (r.ok && Number.isFinite(r.lat) && Number.isFinite(r.lng)) {
          return done({ status: 'ok', lat: r.lat as number, lng: r.lng as number, accuracy: Number(r.accuracy ?? 0) });
        }
      } catch {
        // fall through
      }
      done({ status: 'unavailable' });
    };
    try {
      bridge.requestPreciseLocation!();
    } catch {
      done({ status: 'unavailable' });
    }
  });
}
