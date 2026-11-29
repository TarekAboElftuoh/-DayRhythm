import { useEffect, useRef, useState } from 'react';
import type {
  ActiveTab,
  AppLanguage,
  DayMode,
  PeriodicRitualStatus,
  QuietModeType,
  SharedChangelogEntry,
  SurfaceTheme,
  SyncTierMode,
} from '../types/dayrhythm';
import type { UpdateCheckResult } from '../services/updateCheckService';
import { INITIAL_CHANGELOG, INITIAL_PERIODIC_RITUALS } from '../utils/appHelpers';
import { SURFACE_THEME_STORAGE_KEY } from './coreStorage';

/** Tab, language, theme, quiet-mode and other presentation-level state. */
export function useCoreUiState() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const hasOpenedAssistantRef = useRef(false);
  if (activeTab === 'assistant') hasOpenedAssistantRef.current = true;

  useEffect(() => {
    const isMobilePlatform =
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || window.innerWidth < 768;
    if ((isMobilePlatform && activeTab === 'overlay') || (!isMobilePlatform && activeTab === 'mobile')) {
      setActiveTab('dashboard');
    }
  }, [activeTab]);

  const [language, setLanguage] = useState<AppLanguage>('ar');
  const [dayMode] = useState<DayMode>('normal');
  const [isFridayMode, setIsFridayMode] = useState<boolean>(() => new Date().getDay() === 5);
  const [includeBiweeklyPcCleanup, setIncludeBiweeklyPcCleanup] = useState<boolean>(true);
  const [surfaceTheme, setSurfaceTheme] = useState<SurfaceTheme>(() => {
    try {
      const saved = localStorage.getItem(SURFACE_THEME_STORAGE_KEY);
      if (saved === 'amoled' || saved === 'obsidian') return saved;
    } catch { /* ignore */ }
    return 'amoled';
  });

  const [quietMode, setQuietMode] = useState<QuietModeType>(() => {
    try {
      const saved = localStorage.getItem('dayrhythm_quiet_mode_v1');
      if (saved === 'normal' || saved === 'mute_audio' || saved === 'vibrate_only' || saved === 'silent_all') {
        return saved;
      }
    } catch { /* ignore */ }
    return 'normal';
  });
  const [quietUntilTs, setQuietUntilTs] = useState<number | null>(() => {
    try {
      const raw = localStorage.getItem('dayrhythm_quiet_until_ts_v1');
      if (!raw || raw === 'null') return null;
      const parsed = Number(raw);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    } catch {
      return null;
    }
  });
  const [quietRemainingSec, setQuietRemainingSec] = useState<number>(() => {
    try {
      const savedMode = localStorage.getItem('dayrhythm_quiet_mode_v1');
      if (!savedMode || savedMode === 'normal') return 0;
      const rawUntil = localStorage.getItem('dayrhythm_quiet_until_ts_v1');
      if (!rawUntil || rawUntil === 'null') return 0;
      const until = Number(rawUntil);
      if (Number.isFinite(until) && until > Date.now()) return Math.max(1, Math.ceil((until - Date.now()) / 1000));
    } catch { /* ignore */ }
    return 0;
  });
  const [stealthAudioOnly, setStealthAudioOnly] = useState<boolean>(() => {
    try { return localStorage.getItem('dayrhythm_stealth_audio_only_v1') === '1'; } catch { return false; }
  });
  const [adhanOverrideSilent, setAdhanOverrideSilent] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('dayrhythm_adhan_override_silent_v1');
      return saved === null ? true : saved === '1';
    } catch { return true; }
  });
  const [syncTier, setSyncTier] = useState<SyncTierMode>('google_calendar_api');
  const [periodicRituals, setPeriodicRituals] = useState<PeriodicRitualStatus[]>(() => INITIAL_PERIODIC_RITUALS);
  const [changelog, setChangelog] = useState<SharedChangelogEntry[]>(INITIAL_CHANGELOG);
  const [isCheckingUpdates, setIsCheckingUpdates] = useState(false);
  const [availableUpdate, setAvailableUpdate] = useState<UpdateCheckResult | null>(null);

  return {
    activeTab, setActiveTab, hasOpenedAssistantRef, language, setLanguage, dayMode,
    isFridayMode, setIsFridayMode, includeBiweeklyPcCleanup, setIncludeBiweeklyPcCleanup,
    surfaceTheme, setSurfaceTheme, quietMode, setQuietMode, quietUntilTs, setQuietUntilTs,
    quietRemainingSec, setQuietRemainingSec, stealthAudioOnly, setStealthAudioOnly,
    adhanOverrideSilent, setAdhanOverrideSilent, syncTier, setSyncTier,
    periodicRituals, setPeriodicRituals, changelog, setChangelog,
    isCheckingUpdates, setIsCheckingUpdates, availableUpdate, setAvailableUpdate,
  };
}
