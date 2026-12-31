import type { AppSyncSettings, OnePlusDeviceSettings } from '../../firebase/typesAndDefaults';
import type { LifeProfile, UiPrefs } from '../../types/dayrhythm';
import type { UserSettingsPayload } from './types';
import { mergeHydrationTodaySlots } from '../../engines/hydration/hydrationSlotMerge';
import { omitUndefined } from './saveCloudUserSettings';

/**
 * Pure deep merge for UserSettingsPayload to prevent nested maps (appSettings, deviceSettings, uiPrefs, lifeProfile)
 * from overwriting sibling properties during concurrent or partial updates.
 */
export function mergeUserSettingsPayloads(
  base?: UserSettingsPayload | null,
  incoming?: UserSettingsPayload | null
): UserSettingsPayload {
  if (!base) return omitUndefined(incoming ?? {});
  if (!incoming) return omitUndefined(base);

  const mergedAppSettings = incoming.appSettings
    ? ({ ...(base.appSettings || {}), ...incoming.appSettings } as AppSyncSettings)
    : base.appSettings;

  const mergedDeviceSettings = incoming.deviceSettings
    ? ({ ...(base.deviceSettings || {}), ...incoming.deviceSettings } as OnePlusDeviceSettings)
    : base.deviceSettings;

  const mergedUiPrefs = incoming.uiPrefs
    ? ({ ...(base.uiPrefs || {}), ...incoming.uiPrefs } as UiPrefs)
    : base.uiPrefs;

  // The first load sends only the answers the account lacks; they must not replace queued ones.
  const specialFast = incoming.specialFastDecisions
    ? { specialFastDecisions: { ...base.specialFastDecisions, ...incoming.specialFastDecisions } }
    : {};

  const mergedLifeProfile = incoming.lifeProfile
    ? ({ ...(base.lifeProfile || {}), ...incoming.lifeProfile } as LifeProfile)
    : base.lifeProfile;

  let hydrationPatch: Partial<UserSettingsPayload> = {};
  if (
    typeof base.cupsLogged === 'number' &&
    typeof incoming.cupsLogged === 'number' &&
    (!base.hydrationDateKey || !incoming.hydrationDateKey || base.hydrationDateKey === incoming.hydrationDateKey)
  ) {
    // Both sides are this device's own patches, so the newer target wins.
    const target = incoming.targetCups || base.targetCups || 13;
    const mergedH = mergeHydrationTodaySlots(
      {
        dateKey: base.hydrationDateKey || incoming.hydrationDateKey || '',
        targetCups: target,
        cupsLogged: base.cupsLogged,
        slotOpIds: base.hydrationSlotOpIds,
        removedOpIds: base.hydrationRemovedOpIds,
        updatedAtMs: base.hydrationUpdatedAtMs ?? base.updatedAtMs ?? 0,
      },
      {
        dateKey: incoming.hydrationDateKey || base.hydrationDateKey || '',
        targetCups: target,
        cupsLogged: incoming.cupsLogged,
        slotOpIds: incoming.hydrationSlotOpIds,
        removedOpIds: incoming.hydrationRemovedOpIds,
        updatedAtMs: incoming.hydrationUpdatedAtMs ?? incoming.updatedAtMs ?? 0,
      }
    );
    hydrationPatch = {
      hydrationDateKey: mergedH.dateKey || incoming.hydrationDateKey,
      cupsLogged: mergedH.cupsLogged,
      targetCups: mergedH.targetCups,
      hydrationSlotOpIds: mergedH.slotOpIds,
      hydrationRemovedOpIds: mergedH.removedOpIds,
      hydrationUpdatedAtMs: mergedH.updatedAtMs,
    };
  }

  // Preserve newer/non-empty medications when merging userDoc + profileDoc.
  let medsPatch: Partial<UserSettingsPayload> = {};
  if (Array.isArray(base.medications) && Array.isArray(incoming.medications)) {
    const baseMeta = base as UserSettingsPayload & { medicationsUpdatedAt?: number };
    const incMeta = incoming as UserSettingsPayload & { medicationsUpdatedAt?: number };
    const baseTs = typeof baseMeta.medicationsUpdatedAt === 'number' ? baseMeta.medicationsUpdatedAt : 0;
    const incTs = typeof incMeta.medicationsUpdatedAt === 'number' ? incMeta.medicationsUpdatedAt : 0;
    if ((incTs === 0 && baseTs > 0) || (incTs > 0 && baseTs > incTs) || (incoming.medications.length === 0 && incTs === 0 && base.medications.length > 0)) {
      medsPatch = {
        medications: base.medications,
        ...(baseTs > 0 ? { medicationsUpdatedAt: baseTs } : {}),
      } as Partial<UserSettingsPayload>;
    }
  }

  const result = {
    ...base,
    ...incoming,
    ...medsPatch,
    ...hydrationPatch,
    ...specialFast,
    appSettings: mergedAppSettings,
    deviceSettings: mergedDeviceSettings,
    uiPrefs: mergedUiPrefs,
    lifeProfile: mergedLifeProfile,
    ...(base.fieldUpdatedAtMs || incoming.fieldUpdatedAtMs
      ? { fieldUpdatedAtMs: { ...base.fieldUpdatedAtMs, ...incoming.fieldUpdatedAtMs } }
      : {}),
  };
  return omitUndefined(result);
}
