import type { LifeProfile, SunlightSettings, SunlightSettingsPatch, TimelinePrefsSettings } from '../types/dayrhythm';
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
  },
  deps: { sunlightSettings: SunlightSettings; handleUpdateSunlightSettings: (next: SunlightSettings) => void }
): void {
  if (extras.sunlightPatch) deps.handleUpdateSunlightSettings(mergeSunlightSettings(deps.sunlightSettings, extras.sunlightPatch));
  if (extras.timelinePatch) {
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
