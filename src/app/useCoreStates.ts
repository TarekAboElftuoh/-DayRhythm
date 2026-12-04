import { useCallback } from 'react';
import { STORAGE_KEY } from '../utils/appHelpers/storage';
import { SCHEMA_VERSION } from '../utils/schemaMigration';
import { sanitizeLifeProfile } from './sanitizers';
import { useCoreUiState } from './useCoreUiState';
import { useCoreProfileState } from './useCoreProfileState';
import { useCoreAlertState } from './useCoreAlertState';
import { useCoreSyncState } from './useCoreSyncState';

export { SURFACE_THEME_STORAGE_KEY, TRAVEL_STATE_STORAGE_KEY, readMigratedStorageBundle } from './coreStorage';

/**
 * Composes the domain state hooks (UI, profile, alerts, sync) into the single
 * core-state object consumed by the app. Public API is unchanged.
 */
export function useCoreStates() {
  const ui = useCoreUiState();
  const profile = useCoreProfileState();
  const alerts = useCoreAlertState();
  const sync = useCoreSyncState();

  const updateLifeProfileLocal = useCallback((updater: Parameters<typeof profile.setLifeProfile>[0]) => {
    sync.localWriteLockUntilRef.current = Date.now() + 300;
    const nowMs = Date.now();
    const prev = profile.lifeProfileRef.current;
    const next = sanitizeLifeProfile(typeof updater === 'function' ? updater(prev) : updater);
    profile.lifeProfileRef.current = next;
    profile.setLifeProfile(next);
    try {
      const currentRaw = localStorage.getItem(STORAGE_KEY);
      const current = currentRaw ? JSON.parse(currentRaw) : {};
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...current, schemaVersion: SCHEMA_VERSION, lifeProfile: next }));
      localStorage.setItem('dayrhythm_life_profile_updated_at_v1', String(nowMs));
    } catch { /* ignore */ }
    void sync.pushToTasksVaultRef.current({ lifeProfile: next });
    return next;
  }, [profile.lifeProfileRef, profile.setLifeProfile, sync.localWriteLockUntilRef, sync.pushToTasksVaultRef]);

  return {
    ...ui,
    ...profile,
    ...alerts,
    ...sync,
    updateLifeProfileLocal,
  };
}
