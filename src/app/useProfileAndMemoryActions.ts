import { SURFACE_THEME_STORAGE_KEY } from './useCoreStates';
import { useMemoryAndSleepHandlers } from './useMemoryAndSleepHandlers';
import { useUiAndProfileHandlers } from './useUiAndProfileHandlers';
import type { AppBaseState } from './useAppBaseState';
import type { AppSyncWorkspace } from './useAppSyncWorkspace';
import type { AppSyncCloud } from './useAppSyncCloud';

export function useProfileAndMemoryActions(b: AppBaseState, p0: AppSyncWorkspace, p1: AppSyncCloud) {
  const {
    lifeProfile,
    activeTimeZone,
    selectedLogoIdRef,
    capsulePrefsRef,
    surfaceThemeRef,
    deviceSettingsRef,
    lifeProfileRef,
    localWriteLockUntilRef,
    setCapsulePrefs,
    setSelectedLogoId,
    setFastingOverride,
    setSurfaceTheme,
    setDeviceSettings,
    setLifeProfile,
    updateLifeProfileLocal,
    showToast,
    dailyRhythmPlan,
    memories,
    setPendingAssistantPrompt,
    handleSelectTab,
    setMemories,
    setChatMessages,
  } = b;
  const { pushFullCloudBackupImmediately } = p0;
  const { saveCloudUserSettingsImmediately, pushToTasksVaultImmediately } = p1;

  const {
    syncUiPrefsCloud,
    handleSaveCloudApiUrl,
    handleUpdateCapsulePrefs,
    handleSelectBrandLogo,
    handleResetBrandLogo,
    handleChangeFastingOverride,
    handleToggleSurfaceTheme,
    handleUpdateDeviceSettings,
    handleUpdateLifeProfile,
    handleQuickUpdateWeight,
    handleToggleLowEnergyToday,
  } = useUiAndProfileHandlers({
    activeTimeZone,
    lifeProfile,
    SURFACE_THEME_STORAGE_KEY,
    selectedLogoIdRef,
    capsulePrefsRef,
    surfaceThemeRef,
    deviceSettingsRef,
    lifeProfileRef,
    localWriteLockUntilRef,
    setCapsulePrefs,
    setSelectedLogoId,
    setFastingOverride,
    setSurfaceTheme,
    setDeviceSettings,
    setLifeProfile,
    updateLifeProfileLocal,
    pushToTasksVaultImmediately,
    pushFullCloudBackupImmediately,
    saveCloudUserSettingsImmediately,
    showToast,
  });

  const {
    handleUpdateSoundRepeat,
    handleLogSleepQuality,
    handleOpenAssistantWithPrompt,
    handleAddMemory,
    handleDeleteMemory,
    handleUpdateMemory,
    handleResetChatMode,
    handleExecuteMemoryActions,
  } = useMemoryAndSleepHandlers({
    activeTimeZone,
    lifeProfile,
    dailyRhythmPlan,
    memories,
    updateLifeProfileLocal,
    setPendingAssistantPrompt,
    handleSelectTab,
    setMemories,
    setChatMessages,
    pushToTasksVaultImmediately,
    pushFullCloudBackupImmediately,
    showToast,
  });

  return {
    handleSaveCloudApiUrl,
    handleUpdateCapsulePrefs,
    handleSelectBrandLogo,
    handleResetBrandLogo,
    handleChangeFastingOverride,
    handleToggleSurfaceTheme,
    handleUpdateDeviceSettings,
    handleUpdateLifeProfile,
    handleQuickUpdateWeight,
    handleToggleLowEnergyToday,
    handleUpdateSoundRepeat,
    handleLogSleepQuality,
    handleOpenAssistantWithPrompt,
    handleAddMemory,
    handleDeleteMemory,
    handleUpdateMemory,
    handleResetChatMode,
    handleExecuteMemoryActions,
  };
}
