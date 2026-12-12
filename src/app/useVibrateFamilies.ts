import { useCallback } from 'react';
import type { LifeProfile } from '../types/dayrhythm';
import type { AlarmFamily } from '../services/nativeBridgeTypes';
import { sendEntity } from '../services/spircClient';
import { sanitizeVibrateSoundFamilies } from './vibrateSoundFamilies';

/** Lightweight write path for Vibrate sound-family chips (avoids full backup & toast per tap). */
export function useVibrateFamilies(
  updateLifeProfileLocal: (updater: (prev: LifeProfile) => LifeProfile) => LifeProfile,
) {
  return useCallback(
    (families: AlarmFamily[]) => {
      const next = updateLifeProfileLocal((p) => ({
        ...p,
        vibrateSoundFamilies: sanitizeVibrateSoundFamilies(families),
      }));
      sendEntity('setting', 'lifeProfile', { value: next });
    },
    [updateLifeProfileLocal],
  );
}
