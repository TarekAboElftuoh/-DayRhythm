import React from 'react';
import { X } from 'lucide-react';
import type { DailyRhythmPlan, LifeProfile } from '../../types/dayrhythm';
import { SunlightSettingsSection } from '../SunlightSettingsSection';
import type { LifeProfileModalProps } from './types';
import { DayModesSection } from './DayModesSection';
import { AppearanceCard } from './AppearanceCard';
import { PrayerSettingsSection } from './PrayerSettingsSection';
import { SleepFastingSection } from './SleepFastingSection';
import { ScreenShieldSettingsCard } from './ScreenShieldSettingsCard';
import { WaterBodySection } from './WaterBodySection';
import { AlertsSoundSection } from './AlertsSoundSection';
import { LocationSection } from './LocationSection';
import { GeminiMemorySection } from './GeminiMemorySection';
import { AccountSection } from './AccountSection';
import { SettingsPanes, type SettingsPane } from './SettingsPanes';

/** Header plus the eight cross-platform Settings sections, in fixed order. */
export const SettingsLayout: React.FC<{
  p: LifeProfileModalProps;
  draft: LifeProfile;
  updateDraft: (updater: (prev: LifeProfile) => LifeProfile) => void;
  previewPlan: DailyRhythmPlan;
  headerTitle: React.ReactNode;
  onClose: () => void;
  /** Closes Settings (asking first when dirty), then runs the action. */
  onLeaveTo: (action: () => void) => void;
  /** PC: a section list beside one section instead of one long column. */
  twoPane: boolean;
}> = ({ p, draft, updateDraft, previewPlan, headerTitle, onClose, onLeaveTo, twoPane }) => {
  const sections: SettingsPane[] = [
    {
      id: 'day',
      label: 'اليوم والمظهر',
      node: (
        <div className="space-y-3">
          <DayModesSection
            language={p.language}
            onToggleLanguage={p.onToggleLanguage}
            lowEnergyActive={p.lowEnergyActive}
            onToggleLowEnergyToday={p.onToggleLowEnergyToday}
            travelActive={p.travelActive}
            onOpenTravel={() => onLeaveTo(p.onOpenTravel)}
          />
          <AppearanceCard
            prayers={p.prayers}
            previewPlan={previewPlan}
            activeBrandLogo={p.activeBrandLogo}
            onOpenLogoPicker={p.onOpenLogoPicker}
          />
        </div>
      ),
    },
    {
      id: 'prayer',
      label: 'الصلاة',
      node: (
        <PrayerSettingsSection
          draft={draft}
          updateDraft={updateDraft}
          includePrayerAnchors={p.includePrayerAnchors ?? true}
          onToggleIncludePrayerAnchors={p.onToggleIncludePrayerAnchors}
          adhanOverrideSilent={p.adhanOverrideSilent ?? false}
          onToggleAdhanOverrideSilent={p.onToggleAdhanOverrideSilent}
        />
      ),
    },
    {
      id: 'sleep',
      label: 'النوم والصيام',
      node: (
        <div className="space-y-3">
          <SleepFastingSection draft={draft} updateDraft={updateDraft} previewPlan={previewPlan} />
          <ScreenShieldSettingsCard
            bedtimeMin={previewPlan.bedtimeMin}
            wakeMin={previewPlan.wakeMin}
            timeZone={draft.currentTimeZone}
          />
        </div>
      ),
    },
    {
      id: 'body',
      label: 'الجسم والشمس',
      node: (
        <div className="space-y-3">
          <WaterBodySection draft={draft} updateDraft={updateDraft} previewPlan={previewPlan} />
          {p.sunlightSettings && p.onUpdateSunlightSettings && (
            <SunlightSettingsSection settings={p.sunlightSettings} onChange={p.onUpdateSunlightSettings} />
          )}
        </div>
      ),
    },
    {
      id: 'alerts',
      label: 'التنبيهات',
      node: (
        <AlertsSoundSection
          draft={draft}
          updateDraft={updateDraft}
          soundRepeats={p.soundRepeats}
          onUpdateSoundRepeat={p.onUpdateSoundRepeat}
          onTriggerTaskAlert={p.onTriggerTaskAlert}
          onOpenDeviceTab={() => onLeaveTo(p.onOpenDeviceTab)}
        />
      ),
    },
    {
      id: 'location',
      label: 'الموقع',
      node: (
        <LocationSection
          draft={draft}
          updateDraft={updateDraft}
          onDetectGpsLocation={p.onDetectGpsLocation}
          isDetectingGps={p.isDetectingGps}
        />
      ),
    },
    {
      id: 'gemini',
      label: 'Gemini',
      node: (
        <GeminiMemorySection
          isOpen={p.isOpen}
          memories={p.memories}
          onAddMemory={p.onAddMemory}
          onUpdateMemory={p.onUpdateMemory}
          onDeleteMemory={p.onDeleteMemory}
        />
      ),
    },
    {
      id: 'account',
      label: 'الحساب والنسخ',
      node: (
        <AccountSection
          calendarConnected={p.calendarConnected ?? false}
          onSignOut={p.onGoogleSignOut && (() => onLeaveTo(() => void p.onGoogleSignOut?.()))}
          googleDriveSynced={p.googleDriveSynced ?? false}
          onSyncGoogleDriveNow={p.onSyncGoogleDriveNow}
          isSyncingGoogleDrive={p.isSyncingGoogleDrive ?? false}
          onExportBackupJson={p.onExportBackupJson}
          onImportBackupJson={p.onImportBackupJson}
        />
      ),
    },
  ];

  return (
    <>
      <div className="flex items-center justify-between gap-3 pb-3 border-b border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)]">
        <div className="min-w-0 text-start">
          {headerTitle}
          <p className="text-xs text-[var(--text-muted)] mt-1">
            تُحفظ بياناتك في حسابك، بينما يبقى المظهر واللغة على هذا الجهاز
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] transition-colors cursor-pointer shrink-0"
          aria-label="إغلاق"
        >
          <X strokeWidth={1.75} className="w-5 h-5" />
        </button>
      </div>
      <SettingsPanes sections={sections} twoPane={twoPane} />
    </>
  );
};
