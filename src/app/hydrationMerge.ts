/** Fresh-install hydration: what to keep from this device when the account's settings arrive. */
import type { LifeProfile } from '../types/dayrhythm';
import type { UserSettingsPayload } from '../services/cloudState/types';

export type DeviceLocationFix = Pick<LifeProfile, 'currentLat' | 'currentLng' | 'currentCityName' | 'currentTimeZone'>;

let sessionFix: DeviceLocationFix | null = null;

/** Remembers this session's GPS/timezone fix so a cloud profile cannot silently replace it. */
export function recordDeviceLocationFix(fix: Partial<DeviceLocationFix>): void {
  const base = sessionFix ?? ({} as Partial<DeviceLocationFix>);
  const next = { ...base, ...fix };
  if (
    typeof next.currentLat === 'number' && typeof next.currentLng === 'number' &&
    typeof next.currentCityName === 'string' && typeof next.currentTimeZone === 'string'
  ) {
    sessionFix = next as DeviceLocationFix;
  }
}

export const getDeviceLocationFix = (): DeviceLocationFix | null => sessionFix;
export const resetDeviceLocationFix = (): void => { sessionFix = null; };

const FULL_DOC_KEYS = ['lifeProfile', 'appSettings', 'deviceSettings'] as const;

/** Drops queued whole-object patches the account already holds; empty patches vanish. */
export function filterQueuedPatches(
  queue: ReadonlyArray<Partial<UserSettingsPayload>>,
  cloud: Partial<UserSettingsPayload> | null
): Array<Partial<UserSettingsPayload>> {
  if (!cloud) return [...queue];
  const out: Array<Partial<UserSettingsPayload>> = [];
  for (const patch of queue) {
    const next: Record<string, unknown> = { ...patch };
    for (const key of FULL_DOC_KEYS) {
      if (key in next && (cloud as Record<string, unknown>)[key] !== undefined) delete next[key];
    }
    if (Object.keys(next).length > 0) out.push(next as Partial<UserSettingsPayload>);
  }
  return out;
}

/** The cloud profile with only the device's location fields on top; null when nothing differs. */
export function overlayDeviceLocation(profile: LifeProfile, fix: DeviceLocationFix | null): LifeProfile | null {
  if (!fix) return null;
  const changed =
    profile.currentLat !== fix.currentLat || profile.currentLng !== fix.currentLng ||
    profile.currentCityName !== fix.currentCityName || profile.currentTimeZone !== fix.currentTimeZone;
  return changed ? { ...profile, ...fix } : null;
}
