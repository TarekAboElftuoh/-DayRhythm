import { useCallback, useEffect } from 'react';
import type React from 'react';
import type { LifeProfile, SurfaceTheme, UiPrefs } from '../types/dayrhythm';
import type { CapsulePrefs } from '../components/FloatingPiPCapsule';
import { normalizeCapsuleSoundKey } from '../components/pip/types';
import type { TasksVaultPayload } from '../types/appTypes';
import type { UserSettingsPayload } from '../services/cloudState/types';
import { sanitizeDeviceSettings } from '../firebase/profileSanitizers';
import { sanitizeUiPrefs } from '../firebase/habitSanitizers';
import type { OnePlusDeviceSettings } from '../firebase/typesAndDefaults';
import { DEFAULT_LOGO_ID, getLogoConceptById, SELECTED_LOGO_STORAGE_KEY } from '../components/logoRegistry';
import { getDateIsoInTimeZone } from '../engines/prayerEngine';
import { getSavedCloudApiUrl } from '../services/api/transport';
import { CAPSULE_PREFS_STORAGE_KEY, STORAGE_KEY } from '../utils/appHelpers/storage';
import { sanitizeLifeProfile } from './sanitizers';
import { sendEntity } from '../services/spircClient';
import { DEFAULT_VIBRATE_SOUND_FAMILIES, setVibrateSoundFamilies } from '../services/nativeBridgeTypes';
import {
  readStoredShowSystemEvents,
  readStoredViewMode,
  TIMELINE_PREFS_EVENT,
  type TimelinePrefsPatch,
} from '../components/timeline/useTimelineViewMode';

export interface UseUiAndProfileHandlersParams {
  activeTimeZone: string;
  lifeProfile: LifeProfile;
  SURFACE_THEME_STORAGE_KEY: string;
  selectedLogoIdRef: React.MutableRefObject<string>;
  capsulePrefsRef: React.MutableRefObject<CapsulePrefs>;
  surfaceThemeRef: React.MutableRefObject<SurfaceTheme>;
  deviceSettingsRef: React.MutableRefObject<OnePlusDeviceSettings>;
  lifeProfileRef: React.MutableRefObject<LifeProfile>;
  localWriteLockUntilRef: React.MutableRefObject<number>;
  setCapsulePrefs: React.Dispatch<React.SetStateAction<CapsulePrefs>>;
  setSelectedLogoId: React.Dispatch<React.SetStateAction<string>>;
  setFastingOverride: (value?: 'auto' | 'fasting' | 'normal', dateKey?: string) => void;
  setSurfaceTheme: React.Dispatch<React.SetStateAction<SurfaceTheme>>;
  setDeviceSettings: React.Dispatch<React.SetStateAction<OnePlusDeviceSettings>>;
  setLifeProfile: React.Dispatch<React.SetStateAction<LifeProfile>>;
  updateLifeProfileLocal: (updater: (prev: LifeProfile) => LifeProfile) => LifeProfile;
  pushToTasksVaultImmediately: (patch?: Partial<TasksVaultPayload>) => Promise<void>;
  pushFullCloudBackupImmediately: (customToken?: string, overrides?: { lifeProfile?: LifeProfile }) => Promise<boolean>;
  saveCloudUserSettingsImmediately: (patch?: Partial<UserSettingsPayload>) => Promise<void>;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
}

export function useUiAndProfileHandlers(p: UseUiAndProfileHandlersParams) {
  const syncUiPrefsCloud = useCallback(
    (
      nextLogoId?: string,
      nextCapsule?: Partial<CapsulePrefs>,
      cloudApiUrlOverride?: string,
      timelinePatch?: TimelinePrefsPatch
    ) => {
      const effectiveLogo = nextLogoId || p.selectedLogoIdRef.current;
      const effectiveCapsule: CapsulePrefs = { ...p.capsulePrefsRef.current, ...(nextCapsule || {}) };
      const effectiveUrl = cloudApiUrlOverride !== undefined ? cloudApiUrlOverride : getSavedCloudApiUrl();
      const clean: UiPrefs = sanitizeUiPrefs({
        selectedLogoId: effectiveLogo,
        capsuleOrientation: effectiveCapsule.orientation,
        capsuleSize: effectiveCapsule.size,
        capsuleSoundKey: effectiveCapsule.soundKey,
        timelineView: timelinePatch?.timelineView ?? readStoredViewMode(),
        showSystemEvents: timelinePatch?.showSystemEvents ?? readStoredShowSystemEvents(),
        cloudApiUrl: effectiveUrl || undefined,
      }) ?? { selectedLogoId: DEFAULT_LOGO_ID };
      if (clean.selectedLogoId) p.selectedLogoIdRef.current = clean.selectedLogoId;
      p.capsulePrefsRef.current = {
        ...effectiveCapsule,
        orientation: clean.capsuleOrientation ?? effectiveCapsule.orientation,
        size: clean.capsuleSize ?? effectiveCapsule.size,
        soundKey: normalizeCapsuleSoundKey(clean.capsuleSoundKey ?? effectiveCapsule.soundKey),
      };
      // Shape and size stay on this device.
      const { capsuleOrientation: _o, capsuleSize: _s, ...shared } = clean;
      sendEntity('setting', 'uiPrefs', { value: shared });
      void p.pushToTasksVaultImmediately({ uiPrefs: shared });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [p.pushToTasksVaultImmediately]
  );

  const handleSaveCloudApiUrl = useCallback(
    (url: string) => syncUiPrefsCloud(p.selectedLogoIdRef.current, p.capsulePrefsRef.current, url),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [syncUiPrefsCloud]
  );

  const handleUpdateCapsulePrefs = useCallback(
    (next: CapsulePrefs) => {
      p.setCapsulePrefs(next);
      p.capsulePrefsRef.current = next;
      try { window.localStorage.setItem(CAPSULE_PREFS_STORAGE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      syncUiPrefsCloud(undefined, next);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [syncUiPrefsCloud]
  );

  useEffect(() => {
    const onCapsulePrefs = (ev: Event) => {
      const d = (ev as CustomEvent<Partial<CapsulePrefs>>).detail || {};
      handleUpdateCapsulePrefs({
        ...p.capsulePrefsRef.current,
        ...(d.soundKey ? { soundKey: normalizeCapsuleSoundKey(d.soundKey) } : {}),
        orientation: d.orientation === 'vertical' ? 'vertical' : 'horizontal',
        size: d.size === 'sm' || d.size === 'lg' ? d.size : 'md',
      });
    };
    window.addEventListener('dayrhythm:capsule-prefs', onCapsulePrefs);
    return () => window.removeEventListener('dayrhythm:capsule-prefs', onCapsulePrefs);
  }, [handleUpdateCapsulePrefs, p.capsulePrefsRef]);

  useEffect(() => {
    const onTimelinePrefs = (ev: Event) => {
      const d = (ev as CustomEvent<TimelinePrefsPatch>).detail || {};
      syncUiPrefsCloud(undefined, undefined, undefined, d);
    };
    window.addEventListener(TIMELINE_PREFS_EVENT, onTimelinePrefs);
    return () => window.removeEventListener(TIMELINE_PREFS_EVENT, onTimelinePrefs);
  }, [syncUiPrefsCloud]);

  const handleSelectBrandLogo = useCallback(
    (id: string) => {
      p.setSelectedLogoId(id);
      p.selectedLogoIdRef.current = id;
      try { window.localStorage.setItem(SELECTED_LOGO_STORAGE_KEY, id); } catch { /* ignore */ }
      syncUiPrefsCloud(id);
      const picked = getLogoConceptById(id);
      if (picked) p.showToast(`تم تفعيل ومزامنة شعار «${picked.titleAr}» على أجهزتك ✓`, 'success');
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [p.showToast, syncUiPrefsCloud]
  );

  const handleResetBrandLogo = useCallback(() => {
    p.setSelectedLogoId(DEFAULT_LOGO_ID);
    p.selectedLogoIdRef.current = DEFAULT_LOGO_ID;
    try { window.localStorage.setItem(SELECTED_LOGO_STORAGE_KEY, DEFAULT_LOGO_ID); } catch { /* ignore */ }
    syncUiPrefsCloud(DEFAULT_LOGO_ID);
    p.showToast('تمت العودة للشعار الافتراضي (أفق الشروق الزجاجي) ومزامنته ✓', 'success');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.showToast, syncUiPrefsCloud]);

  const handleChangeFastingOverride = useCallback(
    (next: 'auto' | 'fasting' | 'normal') => {
      const dateKey = getDateIsoInTimeZone(p.activeTimeZone);
      p.setFastingOverride(next, dateKey);
      // Value first: a peer then sees {new value, old date} = 'auto', never an old value as today's.
      sendEntity('setting', 'fastingOverride', { value: next });
      sendEntity('setting', 'fastingOverrideDateKey', { value: dateKey });
      void p.pushToTasksVaultImmediately({ fastingOverride: next, fastingOverrideDateKey: dateKey });
    },
    [p.activeTimeZone, p.pushToTasksVaultImmediately, p.setFastingOverride]
  );

  const handleToggleSurfaceTheme = useCallback(
    (theme: SurfaceTheme) => {
      p.surfaceThemeRef.current = theme;
      p.setSurfaceTheme(theme);
      try { localStorage.setItem(p.SURFACE_THEME_STORAGE_KEY, theme); } catch { /* ignore */ }
      p.localWriteLockUntilRef.current = Date.now() + 3000;
      sendEntity('setting', 'surfaceTheme', { value: theme });
      void p.saveCloudUserSettingsImmediately({ surfaceTheme: theme });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [p.saveCloudUserSettingsImmediately]
  );

  const handleUpdateDeviceSettings = useCallback(
    (patch: Partial<OnePlusDeviceSettings>) => {
      const next = sanitizeDeviceSettings({ ...p.deviceSettingsRef.current, ...patch });
      p.deviceSettingsRef.current = next;
      p.setDeviceSettings(next);
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...parsed, deviceSettings: next }));
      } catch { /* ignore */ }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const handleUpdateLifeProfile = useCallback(
    (patch: Partial<LifeProfile>) => {
      const nextProfile = sanitizeLifeProfile({ ...p.lifeProfileRef.current, ...patch });
      p.lifeProfileRef.current = nextProfile;
      p.setLifeProfile(nextProfile);
      try {
        const currentRaw = localStorage.getItem(STORAGE_KEY);
        const current = currentRaw ? JSON.parse(currentRaw) : {};
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...current, lifeProfile: nextProfile }));
      } catch { /* ignore */ }
      setVibrateSoundFamilies(nextProfile.vibrateSoundFamilies ?? DEFAULT_VIBRATE_SOUND_FAMILIES);
      p.showToast('تم حفظ وتحديث «الدستور الشخصي» ومزامنته سحابياً ✓', 'success');
      void p.pushFullCloudBackupImmediately(undefined, { lifeProfile: nextProfile });
      sendEntity('setting', 'lifeProfile', { value: nextProfile });
      void p.pushToTasksVaultImmediately({ lifeProfile: nextProfile });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [p.showToast, p.pushFullCloudBackupImmediately, p.pushToTasksVaultImmediately]
  );

  const handleQuickUpdateWeight = useCallback(
    (nextWeightKg: number) => {
      const clamped = Math.max(30, Math.min(250, Math.round(nextWeightKg * 10) / 10));
      p.localWriteLockUntilRef.current = Date.now() + 300;
      const nextProfile = sanitizeLifeProfile({ ...p.lifeProfileRef.current, weightKg: clamped });
      p.lifeProfileRef.current = nextProfile;
      p.setLifeProfile(nextProfile);
      try {
        const currentRaw = localStorage.getItem(STORAGE_KEY);
        const current = currentRaw ? JSON.parse(currentRaw) : {};
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...current, lifeProfile: nextProfile }));
      } catch { /* ignore */ }
      p.showToast(`⚖️ تم تحديث الوزن إلى ${clamped} كجم وإعادة حساب الماء تلقائياً`);
      void p.pushFullCloudBackupImmediately(undefined, { lifeProfile: nextProfile });
      sendEntity('setting', 'lifeProfile', { value: nextProfile });
      void p.pushToTasksVaultImmediately({ lifeProfile: nextProfile });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [p.showToast, p.pushFullCloudBackupImmediately, p.pushToTasksVaultImmediately]
  );

  const handleToggleLowEnergyToday = useCallback(() => {
    const todayIso = getDateIsoInTimeZone(p.activeTimeZone);
    const nextActive = p.lifeProfile.lowEnergyDateKey !== todayIso;
    const nextProfile = p.updateLifeProfileLocal((prev) =>
      sanitizeLifeProfile({ ...prev, lowEnergyDateKey: nextActive ? todayIso : '' })
    );
    sendEntity('setting', 'lifeProfile', { value: nextProfile });
    void p.saveCloudUserSettingsImmediately({ lifeProfile: nextProfile });
    void p.pushFullCloudBackupImmediately(undefined, { lifeProfile: nextProfile });
    p.showToast(
      nextActive
        ? '🕊️ تم تفعيل «اليوم الهادئ»: الصيام والصلوات وأساسياتك محفوظة وخُفّفت التنبيهات'
        : '✓ تم إنهاء وضع اليوم الهادئ وعاد الإيقاع العادي'
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.activeTimeZone, p.lifeProfile.lowEnergyDateKey, p.pushFullCloudBackupImmediately, p.saveCloudUserSettingsImmediately, p.showToast, p.updateLifeProfileLocal]);

  return {
    syncUiPrefsCloud, handleSaveCloudApiUrl, handleUpdateCapsulePrefs,
    handleSelectBrandLogo, handleResetBrandLogo, handleChangeFastingOverride,
    handleToggleSurfaceTheme, handleUpdateDeviceSettings, handleUpdateLifeProfile,
    handleQuickUpdateWeight, handleToggleLowEnergyToday,
  };
}
