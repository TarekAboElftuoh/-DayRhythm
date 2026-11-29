import { useRef, useState } from 'react';
import type { LifeProfile, TravelState } from '../types/dayrhythm';
import {
  DEFAULT_DEVICE_SETTINGS,
  sanitizeDeviceSettings,
  type OnePlusDeviceSettings,
} from '../firebase';
import { DEFAULT_LIFE_PROFILE } from '../engines/lifeRhythmEngine';
import { getNowMinutesInTimeZone } from '../engines/prayerEngine';
import { STORAGE_KEY } from '../utils/appHelpers';
import { sanitizeLifeProfile, sanitizeTravelState } from './sanitizers';
import { readMigratedStorageBundle, TRAVEL_STATE_STORAGE_KEY } from './coreStorage';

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

  const [fastingOverride, setFastingOverride] = useState<'auto' | 'fasting' | 'normal'>('auto');
  const [isLifeProfileModalOpen, setIsLifeProfileModalOpen] = useState(false);
  const [isDetectingGps, setIsDetectingGps] = useState(false);
  const [locationResolutionState, setLocationResolutionState] = useState<
    'idle' | 'resolving_gps' | 'gps_locked' | 'timezone_fallback'
  >('idle');
  const [nowTickMin, setNowTickMin] = useState<number>(() =>
    getNowMinutesInTimeZone(lifeProfile.currentTimeZone || 'Africa/Cairo')
  );

  return {
    travelState, setTravelState, deviceSettings, setDeviceSettings, lifeProfile, setLifeProfile,
    lifeProfileRef, fastingOverride, setFastingOverride, isLifeProfileModalOpen, setIsLifeProfileModalOpen,
    isDetectingGps, setIsDetectingGps, locationResolutionState, setLocationResolutionState,
    nowTickMin, setNowTickMin,
  };
}
