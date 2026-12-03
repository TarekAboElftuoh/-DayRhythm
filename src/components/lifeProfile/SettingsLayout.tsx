import React from 'react';
import { X } from 'lucide-react';
import type { DailyRhythmPlan, LifeProfile } from '../../types/dayrhythm';
import { isAndroidNative } from '../../services/androidPermissions';
import { isMobileDevice } from '../../services/platform';
import { SunlightSettingsSection } from '../SunlightSettingsSection';
import type { LifeProfileModalProps } from './types';
import { DayModesSection } from './DayModesSection';
import { PrayerSettingsSection } from './PrayerSettingsSection';
import { SleepFastingSection } from './SleepFastingSection';
import { WaterBodySection } from './WaterBodySection';
import { AlertsSoundSection } from './AlertsSoundSection';
import { LocationSection } from './LocationSection';
import { GeminiMemorySection } from './GeminiMemorySection';
import { AccountSection } from './AccountSection';

/** Header plus the nine sections, in their fixed order. */
export const SettingsLayout: React.FC<{
  p: LifeProfileModalProps;
  draft: LifeProfile;
  updateDraft: (updater: (prev: LifeProfile) => LifeProfile) => void;
  previewPlan: DailyRhythmPlan;
  headerTitle: React.ReactNode;
  onClose: () => void;
  /** Closes Settings (asking first when dirty), then runs the action. */
  onLeaveTo: (action: () => void) => void;
}> = ({ p, draft, updateDraft, previewPlan, headerTitle, onClose, onLeaveTo }) => (
  <>
    <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-white/[0.06]">
      <div className="min-w-0">
        {headerTitle}
        <p className="text-xs text-zinc-400 mt-0.5">
          كل الإعدادات والقياسات محفوظة سحابياً — الأولوية لتحديثها عبر شات Gemini مع كامل الحرية اليدوية من هنا
        </p>
      </div>
      <button
        type="button"
        onClick={onClose}
        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-zinc-400 hover:bg-white/[0.06] hover:text-white transition-colors cursor-pointer shrink-0"
        aria-label="إغلاق"
      >
        <X strokeWidth={1.75} className="w-5 h-5" />
      </button>
    </div>

    <DayModesSection
      language={p.language}
      onToggleLanguage={p.onToggleLanguage}
      lowEnergyActive={p.lowEnergyActive}
      onToggleLowEnergyToday={p.onToggleLowEnergyToday}
      travelActive={p.travelActive}
      onOpenTravel={() => onLeaveTo(p.onOpenTravel)}
      isMobile={isMobileDevice()}
      includeBiweeklyPcCleanup={p.includeBiweeklyPcCleanup ?? true}
      onToggleBiweeklyPcCleanup={p.onToggleBiweeklyPcCleanup}
    />
    <PrayerSettingsSection
      draft={draft}
      updateDraft={updateDraft}
      includePrayerAnchors={p.includePrayerAnchors ?? true}
      onToggleIncludePrayerAnchors={p.onToggleIncludePrayerAnchors}
      adhanOverrideSilent={p.adhanOverrideSilent ?? false}
      onToggleAdhanOverrideSilent={p.onToggleAdhanOverrideSilent}
    />
    <SleepFastingSection draft={draft} updateDraft={updateDraft} previewPlan={previewPlan} />
    <WaterBodySection draft={draft} updateDraft={updateDraft} previewPlan={previewPlan} />
    {p.sunlightSettings && p.onUpdateSunlightSettings && (
      <SunlightSettingsSection settings={p.sunlightSettings} onChange={p.onUpdateSunlightSettings} />
    )}
    <AlertsSoundSection
      draft={draft}
      updateDraft={updateDraft}
      soundRepeats={p.soundRepeats}
      onUpdateSoundRepeat={p.onUpdateSoundRepeat}
      onTriggerTaskAlert={p.onTriggerTaskAlert}
      onOpenAndroidPermissions={isAndroidNative() ? () => onLeaveTo(p.onOpenPhoneTab) : undefined}
    />
    <LocationSection
      draft={draft}
      updateDraft={updateDraft}
      onDetectGpsLocation={p.onDetectGpsLocation}
      isDetectingGps={p.isDetectingGps}
    />
    <GeminiMemorySection
      isOpen={p.isOpen}
      memories={p.memories}
      onAddMemory={p.onAddMemory}
      onUpdateMemory={p.onUpdateMemory}
      onDeleteMemory={p.onDeleteMemory}
    />
    <AccountSection
      calendarConnected={p.calendarConnected ?? false}
      onSignOut={p.onGoogleSignOut && (() => onLeaveTo(() => void p.onGoogleSignOut?.()))}
      googleDriveSynced={p.googleDriveSynced ?? false}
      onSyncGoogleDriveNow={p.onSyncGoogleDriveNow}
      isSyncingGoogleDrive={p.isSyncingGoogleDrive ?? false}
      onExportBackupJson={p.onExportBackupJson}
      onImportBackupJson={p.onImportBackupJson}
      activeBrandLogo={p.activeBrandLogo}
      onOpenLogoPicker={p.onOpenLogoPicker}
      onCheckAppUpdates={p.onCheckAppUpdates}
      isCheckingUpdates={p.isCheckingUpdates}
      availableUpdate={p.availableUpdate}
    />
  </>
);
