import type {
  AppLanguage,
  DailyRhythmPlan,
  FreeWindow,
  LifeProfile,
  MedicationItem,
  QuietModeType,
  SettingsSnapshotContext,
  SunlightSettings,
  TravelState,
} from '../types/dayrhythm';
import type { CapsulePrefs } from '../components/FloatingPiPCapsule';
import type { OnePlusDeviceSettings } from '../firebase/typesAndDefaults';
import { readStoredShowSystemEvents, readStoredViewMode } from '../components/timeline/useTimelineViewMode';

export interface BuildSettingsSnapshotParams {
  lifeProfile: LifeProfile;
  phoneChargeLimitPct: number;
  smartChargeAlertEnabled: boolean;
  smartChargeKeepUntilUnplugged: boolean;
  waterRemindersEnabled: boolean;
  quietMode: QuietModeType;
  adhanOverrideSilent: boolean;
  sunMode: boolean;
  language: AppLanguage;
  capsulePrefs: CapsulePrefs;
  deviceSettings: OnePlusDeviceSettings;
  includePrayerAnchors: boolean;
  fastingOverride: 'auto' | 'fasting' | 'normal';
  travelState: TravelState;
  sanctuaryOverrideUntilMs: number;
  freeSlotsToday: FreeWindow[];
  dailyRhythmPlan: DailyRhythmPlan;
  medications: MedicationItem[];
  sunlightSettings: SunlightSettings;
}

export function buildSettingsSnapshot(p: BuildSettingsSnapshotParams): SettingsSnapshotContext {
  return {
    lifeProfile: p.lifeProfile,
    appSettings: {
      phoneChargeLimitPct: p.phoneChargeLimitPct,
      chargeAlertEnabled: p.smartChargeAlertEnabled,
      chargeAlertKeepUntilUnplugged: p.smartChargeKeepUntilUnplugged,
      waterRemindersEnabled: p.waterRemindersEnabled,
      quietMode: p.quietMode,
      adhanSoundInSilent: p.adhanOverrideSilent,
      sunMode: p.sunMode,
      language: p.language,
      capsuleOrientation: p.capsulePrefs.orientation,
      capsuleSize: p.capsulePrefs.size,
      liveAlertsEnabled: p.deviceSettings.liveAlertsEnabled,
      liveAlertsLeadMinutes: p.deviceSettings.liveAlertsLeadMinutes,
      liveAlertsAlwaysOn: p.deviceSettings.liveAlertsAlwaysOn,
      liveAlertsShowCharging: p.deviceSettings.liveAlertsShowCharging,
      persistentCountdownNotif: p.deviceSettings.persistentCountdownNotif,
      includePrayerAnchors: p.includePrayerAnchors,
    },
    fastingOverride: p.fastingOverride,
    travelState: p.travelState,
    sunlightSettings: p.sunlightSettings,
    // A getter: the view can change without re-rendering the memo that holds this snapshot.
    get timeline() { return { timelineView: readStoredViewMode(), showSystemEvents: readStoredShowSystemEvents() }; },
    sanctuaryOverrideUntilMs: p.sanctuaryOverrideUntilMs,
    freeWindows: p.freeSlotsToday,
    seasonalSleepMode: p.dailyRhythmPlan.sleepMode ?? 'long_night',
    medications: p.medications.map((m) => ({ id: m.id, name: m.name, fastingPolicy: m.fastingPolicy })),
  };
}
