/** Account-synced values that also keep a local copy. */
import type { SyncedRhythmPayload } from '../firebase';
import { saveCompleted, storedCompleted } from '../utils/completedStore';
import { mergeRemoteSpecialFastDecisions } from '../utils/specialFastDecisions';
import { adoptRemoteSunlight } from './sunlightStore';

export function applyRemoteAccountExtras(
  remote: SyncedRhythmPayload,
  ctx: {
    completedOverridesRef: { current: Record<string, boolean> };
    setCompletedOverrides: (next: Record<string, boolean>) => void;
  }
): void {
  if (remote.specialFastDecisions) mergeRemoteSpecialFastDecisions(remote.specialFastDecisions);
  adoptRemoteSunlight(remote.sunlightSettings, remote.sunlightSettingsUpdatedAt);
  if (!remote.completedOverrides) return;
  // Account values win; items only this device has (marked offline) are kept.
  const { map } = saveCompleted({ ...storedCompleted(), ...remote.completedOverrides }, remote.completedOverrideDates);
  if (JSON.stringify(map) !== JSON.stringify(ctx.completedOverridesRef.current)) {
    ctx.completedOverridesRef.current = map;
    ctx.setCompletedOverrides(map);
  }
}
