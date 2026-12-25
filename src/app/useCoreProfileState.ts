import { useCallback, useRef, useState } from 'react';
import type { LifeProfile, TravelState } from '../types/dayrhythm';
import { DEFAULT_DEVICE_SETTINGS, type OnePlusDeviceSettings } from '../firebase/typesAndDefaults';
import { sanitizeDeviceSettings } from '../firebase/profileSanitizers';
import { DEFAULT_LIFE_PROFILE } from '../engines/lifeRhythmEngine';
import { DEFAULT_TZ, getDateIsoInTimeZone, getNowMinutesInTimeZone, setActiveTimeZone } from '../engines/prayerEngine';
import { trueNowMs } from '../engines/trueClock';
import { STORAGE_KEY } from '../utils/appHelpers/storage';
import { sanitizeLifeProfile, sanitizeTravelState } from './sanitizers';
import { seedMinuteTick, setMinuteTick, useMinuteDerived } from './stores/clockStore';
import { readMigratedStorageBundle, TRAVEL_STATE_STORAGE_KEY } from './coreStorage';

export type FastingOverride = 'auto' | 'fasting' | 'normal';

/** A fasting override lasts only for the day it was chosen; undated or older ones are ignored. */
export const resolveFastingOverride = (value: FastingOverride, dateKey: string, todayIso: string): FastingOverride =>
  dateKey === todayIso ? value : 'auto';

/** Life profile, device settings, travel state and location resolution. */
export function useCoreProfileState() {
  const [travelState, setTravelState] = useState<TravelState>(() => {
    try {
      const saved = localStorage.getItem(TRAVEL_STATE_STORAGE_KEY);
      if (saved) return sanitizeTravelState(JSON.parse(saved));
      const migrated = readMigratedStorageBundle();
      if (migrated?.travelState) return sanitizeTravelState(migrated.travelState);
    } catch { /* ignore */ }
    return sanitizeTravelState(null);
  });

  const [deviceSettings, setDeviceSettings] = useState<OnePlusDeviceSettings>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.deviceSettings) return sanitizeDeviceSettings(parsed.deviceSettings);
      }
    } catch { /* ignore */ }
    return DEFAULT_DEVICE_SETTINGS;
  });

  const [lifeProfile, setLifeProfile] = useState<LifeProfile>(() => {
    const migrated = readMigratedStorageBundle();
    return migrated?.lifeProfile ? sanitizeLifeProfile(migrated.lifeProfile) : sanitizeLifeProfile(DEFAULT_LIFE_PROFILE);
  });
  const lifeProfileRef = useRef<LifeProfile>(lifeProfile);
  lifeProfileRef.current = lifeProfile;

  const [fasting, setFasting] = useState<{ value: FastingOverride; dateKey: string }>({ value: 'auto', dateKey: '' });
  // Value and date may arrive separately (live sync sends one setting per message).
  const setFastingOverride = useCallback((value?: FastingOverride, dateKey?: string) => {
    setFasting((prev) => {
      const next = { value: value ?? prev.value, dateKey: dateKey ?? prev.dateKey };
      return next.value === prev.value && next.dateKey === prev.dateKey ? prev : next;
    });
  }, []);
  const activeZone = (travelState.active && travelState.location.timeZone) || lifeProfile.currentTimeZone || DEFAULT_TZ;
  setActiveTimeZone(activeZone);
  useState(() => seedMinuteTick(getNowMinutesInTimeZone(activeZone, new Date(trueNowMs()))));
  // Re-renders when the date changes, so the override drops at midnight while the app is open.
  const todayIso = useMinuteDerived(useCallback(() => getDateIsoInTimeZone(activeZone, new Date(trueNowMs())), [activeZone]));
  const fastingOverride = resolveFastingOverride(fasting.value, fasting.dateKey, todayIso);
  const [isLifeProfileModalOpen, setIsLifeProfileModalOpen] = useState(false);
  const [isDetectingGps, setIsDetectingGps] = useState(false);
  const [locationResolutionState, setLocationResolutionState] = useState<
    'idle' | 'resolving_gps' | 'gps_locked' | 'timezone_fallback'
  >('idle');

  return {
    travelState, setTravelState, deviceSettings, setDeviceSettings, lifeProfile, setLifeProfile,
    lifeProfileRef, fastingOverride, setFastingOverride, isLifeProfileModalOpen, setIsLifeProfileModalOpen,
    isDetectingGps, setIsDetectingGps, locationResolutionState, setLocationResolutionState,
    setNowTickMin: setMinuteTick,
  };
}
