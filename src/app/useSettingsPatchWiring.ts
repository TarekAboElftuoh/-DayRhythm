import { useState } from 'react';
import { useSettingsPatchHandler } from './useSettingsPatchHandler';
import type { AppBaseState } from './useAppBaseState';
import type { AppSyncWorkspace } from './useAppSyncWorkspace';
import type { AppSyncCloud } from './useAppSyncCloud';
import type { AppScheduleAndWorkspaceActions } from './useAppScheduleAndWorkspaceActions';
import type { UseSettingsPatchHandlerParams } from './useSettingsPatchHandler';

/** Gathers the settings-patch hook's inputs from the app layers. */
export function useSettingsPatchWiring(
  b: AppBaseState,
  p0: AppSyncWorkspace,
  p1: AppSyncCloud,
  p2: AppScheduleAndWorkspaceActions,
  handleExecuteMedicationActions: UseSettingsPatchHandlerParams['handleExecuteMedicationActions']
) {
  const [settingsAlarmEpoch, setSettingsAlarmEpoch] = useState(0);
  // Every other input shares its name with a field of one of the app layers.
  const handlers = useSettingsPatchHandler({
    ...b,
    handleSetQuietMode: p0.handleSetQuietMode,
    pushFullCloudBackupImmediately: p0.pushFullCloudBackupImmediately,
    saveCloudUserSettingsImmediately: p1.saveCloudUserSettingsImmediately,
    handleUpdateCapsulePrefs: p2.handleUpdateCapsulePrefs,
    handleChangeFastingOverride: p2.handleChangeFastingOverride,
    handleUpdateDeviceSettings: p2.handleUpdateDeviceSettings,
    handleUpdateSoundRepeat: p2.handleUpdateSoundRepeat,
    freeSlotsToday: p2.freeSlotsToday,
    handleToggleAdhanOverrideSilent: p2.handleToggleAdhanOverrideSilent,
    handleApplyTravel: p2.handleApplyTravel,
    handleDisableTravel: p2.handleDisableTravel,
    handleExecuteMedicationActions,
    setSettingsAlarmEpoch,
  });
  return { settingsAlarmEpoch, ...handlers };
}
