import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';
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
import { INITIAL_CHANGELOG, INITIAL_PERIODIC_RITUALS } from '../utils/appHelpers/misc';
import { SURFACE_THEME_STORAGE_KEY } from './coreStorage';
import { loadQuietState } from './quietModeState';
import { seedQuietRemainingSec, setQuietRemainingSec } from './stores/clockStore';
import { resolveNavPlatform } from '../services/platform';
import { LANGUAGE_STORAGE_KEY } from '../utils/localOnlyPrefs';
import { persistedSetter, saveFlag, writeStorage } from '../utils/persistedSetter';
import { useBackPressHandler } from '../utils/useBackPressHandler';

/** Tab, language, theme, quiet-mode and other presentation-level state. */
export function useCoreUiState() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const hasOpenedAssistantRef = useRef(false);
  if (activeTab === 'assistant') hasOpenedAssistantRef.current = true;

  useEffect(() => {
    if (activeTab === (resolveNavPlatform() === 'mobile' ? 'overlay' : 'mobile')) {
      setActiveTab('dashboard');
    }
  }, [activeTab]);

  // Android back leaves any other tab for the dashboard; on the dashboard it backgrounds the app.
  useBackPressHandler(activeTab !== 'dashboard', () => setActiveTab('dashboard'), 'tab');

  const [language, rawSetLanguage] = useState<AppLanguage>(() => {
    try { return localStorage.getItem(LANGUAGE_STORAGE_KEY) === 'en' ? 'en' : 'ar'; } catch { return 'ar'; }
  });
  const languageRef = useRef<AppLanguage>(language);
  languageRef.current = language;
  const [setLanguageLocal] = useState(() => persistedSetter<AppLanguage>(rawSetLanguage, (v) => writeStorage(LANGUAGE_STORAGE_KEY, v)));
  const setLanguage = useCallback((updater: React.SetStateAction<AppLanguage>) => {
    const next = typeof updater === 'function' ? updater(languageRef.current) : updater;
    languageRef.current = next;
    setLanguageLocal(next);
    window.dispatchEvent(new CustomEvent<AppLanguage>('dayrhythm:language-changed', { detail: next }));
  }, [setLanguageLocal]);
  const [dayMode] = useState<DayMode>('normal');
  const [includeBiweeklyPcCleanup, setIncludeBiweeklyPcCleanup] = useState<boolean>(true);
  const [surfaceTheme, setSurfaceTheme] = useState<SurfaceTheme>(() => {
    try {
      const saved = localStorage.getItem(SURFACE_THEME_STORAGE_KEY);
      if (saved === 'amoled' || saved === 'obsidian') return saved;
    } catch { /* ignore */ }
    return 'amoled';
  });

  const [initialQuiet] = useState(() => loadQuietState());
  const [quietMode, setQuietMode] = useState<QuietModeType>(initialQuiet.mode);
  const [quietUntilTs, setQuietUntilTs] = useState<number | null>(initialQuiet.untilTs);
  useState(() => seedQuietRemainingSec(initialQuiet.remainingSec));
  const [stealthAudioOnly, setStealthAudioOnly] = useState<boolean>(() => {
    try { return localStorage.getItem('dayrhythm_stealth_audio_only_v1') === '1'; } catch { return false; }
  });
  const [adhanOverrideSilent, rawSetAdhanOverrideSilent] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('dayrhythm_adhan_override_silent_v1');
      return saved === null ? true : saved === '1';
    } catch { return true; }
  });
  const [setAdhanOverrideSilent] = useState(() =>
    persistedSetter(rawSetAdhanOverrideSilent, saveFlag('dayrhythm_adhan_override_silent_v1')));
  const [syncTier, setSyncTier] = useState<SyncTierMode>('google_calendar_api');
  const [periodicRituals, setPeriodicRituals] = useState<PeriodicRitualStatus[]>(() => INITIAL_PERIODIC_RITUALS);
  const [changelog, setChangelog] = useState<SharedChangelogEntry[]>(INITIAL_CHANGELOG);
  const [isCheckingUpdates, setIsCheckingUpdates] = useState(false);
  const [availableUpdate, setAvailableUpdate] = useState<UpdateCheckResult | null>(null);

  return {
    activeTab, setActiveTab, hasOpenedAssistantRef, language, setLanguage, setLanguageLocal, dayMode,
    includeBiweeklyPcCleanup, setIncludeBiweeklyPcCleanup,
    surfaceTheme, setSurfaceTheme, quietMode, setQuietMode, quietUntilTs, setQuietUntilTs,
    setQuietRemainingSec, stealthAudioOnly, setStealthAudioOnly,
    adhanOverrideSilent, setAdhanOverrideSilent, syncTier, setSyncTier,
    periodicRituals, setPeriodicRituals, changelog, setChangelog,
    isCheckingUpdates, setIsCheckingUpdates, availableUpdate, setAvailableUpdate,
  };
}
