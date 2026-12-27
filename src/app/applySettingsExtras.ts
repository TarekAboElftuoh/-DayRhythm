import type { LifeProfile, SunlightSettings, SunlightSettingsPatch, TimelinePrefsSettings, UnifiedSettingsPatch } from '../types/dayrhythm';
import type { OnePlusDeviceSettings } from '../firebase/typesAndDefaults';
import { applyDeviceExtras } from '../utils/settingsPatch/deviceExtras';
import { SHOW_SYSTEM_EVENTS_STORAGE_KEY, TIMELINE_PREFS_EVENT, TIMELINE_VIEW_STORAGE_KEY } from '../components/timeline/useTimelineViewMode';
import { setVibrateSoundFamilies } from '../services/nativeBridgeTypes';

export function mergeSunlightSettings(current: SunlightSettings, patch: SunlightSettingsPatch): SunlightSettings {
  const { sessions, ...rest } = patch;
  return {
    ...current,
    ...rest,
    sessions: {
      morning: { ...current.sessions.morning, ...sessions?.morning },
      noon: { ...current.sessions.noon, ...sessions?.noon },
      evening: { ...current.sessions.evening, ...sessions?.evening },
    },
  };
}

/** Settings that live outside the life profile and app settings documents. */
export function applySettingsExtras(
  extras: {
    sunlightPatch?: SunlightSettingsPatch;
    timelinePatch?: Partial<TimelinePrefsSettings>;
    profilePatch: Partial<LifeProfile>;
    normalizedPatch: UnifiedSettingsPatch;
  },
  deps: {
    sunlightSettings: SunlightSettings;
    handleUpdateSunlightSettings: (next: SunlightSettings) => void;
    handleUpdateDeviceSettings: (patch: Partial<OnePlusDeviceSettings>) => void;
  }
): void {
  applyDeviceExtras(extras.normalizedPatch, deps);
  if (extras.sunlightPatch) deps.handleUpdateSunlightSettings(mergeSunlightSettings(deps.sunlightSettings, extras.sunlightPatch));
  // The validator may send an empty timeline patch to mark a device-only change.
  if (extras.timelinePatch && Object.keys(extras.timelinePatch).length > 0) {
    const { timelineView, showSystemEvents } = extras.timelinePatch;
    try {
      if (timelineView) localStorage.setItem(TIMELINE_VIEW_STORAGE_KEY, timelineView);
      if (showSystemEvents !== undefined) localStorage.setItem(SHOW_SYSTEM_EVENTS_STORAGE_KEY, String(showSystemEvents));
    } catch { /* ignore */ }
    // The open timeline and the cloud UI prefs both listen for this.
    window.dispatchEvent(new CustomEvent(TIMELINE_PREFS_EVENT, { detail: extras.timelinePatch }));
  }
  if (extras.profilePatch.vibrateSoundFamilies) setVibrateSoundFamilies(extras.profilePatch.vibrateSoundFamilies);
}
