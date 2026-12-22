import React from 'react';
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
import { LocalAiSection } from '../settings/localAi/LocalAiSection';
import { AccountSection } from './AccountSection';
import { SettingsPanes, type SettingsPane } from './SettingsPanes';
import { ModalCloseButton } from '../ui/ModalCloseButton';
import { TopBarUpdateBanner } from '../TopBarUpdateBanner';
import { resolveNavPlatform } from '../../services/platform';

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
          <WaterBodySection draft={draft} updateDraft={updateDraft} previewPlan={previewPlan} reminders={p.waterReminders} />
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
      id: 'localAi',
      label: 'الذكاء المحلي',
      node: <LocalAiSection />,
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
      <div className={`flex items-center justify-between gap-3 pb-3 border-b border-hairline ${twoPane ? '' : 'sticky -top-2 z-10 -mt-2 pt-2 bg-[var(--dr-modal-surface)]'}`}>
        <div className="min-w-0 text-start">
          {headerTitle}
          <p className="dr-phone-meta text-xs text-[var(--text-muted)] mt-1">
            تُحفظ بياناتك في حسابك، بينما يبقى المظهر واللغة على هذا الجهاز
          </p>
        </div>
        <ModalCloseButton onClose={onClose} />
      </div>
      {p.availableUpdate?.hasUpdate && (
        <TopBarUpdateBanner
          language={p.language}
          availableUpdate={p.availableUpdate}
          isMobileEnv={resolveNavPlatform() === 'mobile'}
          onDismissUpdate={p.onDismissUpdate}
        />
      )}
      <SettingsPanes sections={sections} twoPane={twoPane} />
    </>
  );
};
