import React, { useMemo } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { AnimatePresence, m } from 'framer-motion';
import { haptic } from '../services/hapticBridge';
import { AndroidPermissionsCard } from './AndroidPermissionsCard';
import { isAndroidNative } from '../services/androidPermissions';
import { isMobileDevice } from '../services/platform';
import type { LifeProfile } from '../types/dayrhythm';
import { computeDailyRhythmPlan } from '../engines/lifeRhythmEngine';
import { getWeekdayInTimeZone } from '../engines/prayerEngine';
import { useIsMobileViewport, type LifeProfileModalProps } from './lifeProfile/types';
import { useLifeProfileDraft } from './lifeProfile/useLifeProfileDraft';
import { HydrationAndSleepSection } from './lifeProfile/HydrationAndSleepSection';
import { PrayerSettingsSection } from './lifeProfile/PrayerSettingsSection';
import { SanctuaryGpsMemorySection } from './lifeProfile/SanctuaryGpsMemorySection';
import { ScheduleAndAudioSection } from './lifeProfile/ScheduleAndAudioSection';
import { CloudBackupCapsuleSection } from './lifeProfile/CloudBackupCapsuleSection';
import { GeminiApiKeySection } from './lifeProfile/GeminiApiKeySection';
import { ReadOnlyInfoSection } from './lifeProfile/ReadOnlyInfoSection';
import { LifeProfileModalFooter, LifeProfileModalShell } from './lifeProfile/LifeProfileModalShell';

export type { LifeProfileModalProps };

export const LifeProfileModal: React.FC<LifeProfileModalProps> = ({
  isOpen,
  onClose,
  profile,
  prayers,
  memories,
  onAddMemory,
  onUpdateMemory,
  onDeleteMemory,
  onSaveProfile,
  onDetectGpsLocation,
  isDetectingGps,
  includePrayerAnchors = true,
  onToggleIncludePrayerAnchors,
  adhanOverrideSilent = false,
  onToggleAdhanOverrideSilent,
  isFridayMode = false,
  onToggleFridayMode,
  includeBiweeklyPcCleanup = true,
  onToggleBiweeklyPcCleanup,
  calendarConnected = false,
  onGoogleSignOut,
  soundRepeats,
  onUpdateSoundRepeat,
  onTriggerTaskAlert,
  onCheckAppUpdates,
  activeBrandLogo,
  onOpenLogoPicker,
  capsulePrefs,
  onChangeCapsulePrefs,
  googleDriveSynced = false,
  onSyncGoogleDriveNow,
  isSyncingGoogleDrive = false,
  onExportBackupJson,
  onImportBackupJson,
  sunlightSettings,
  onUpdateSunlightSettings,
}) => {
  const {
    draft, rawInputs, setRawInputs, updateDraft, isDirty, isDirtyRef,
    handleRevert, handleNumericChange, handleNumericBlur, commitDraft,
  } = useLifeProfileDraft(isOpen, profile, onSaveProfile);
  const isMobile = isMobileDevice();
  const isMobileViewport = useIsMobileViewport();

  const previewPlan = useMemo(() => {
    const todayW = getWeekdayInTimeZone(draft.currentTimeZone);
    return computeDailyRhythmPlan(draft, prayers, {
      todayWeekday: todayW,
      tomorrowWeekday: (todayW + 1) % 7,
      fastingOverride: 'auto',
    });
  }, [draft, prayers]);

  const handleBarCancel = () => {
    haptic('tick');
    handleRevert();
  };

  const handleBarSave = () => {
    haptic('click');
    commitDraft();
  };

  const handleSave = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    commitDraft();
    onClose();
  };

  const handleClose = () => {
    if (isDirtyRef.current) commitDraft();
    onClose();
  };

  const renderFormContent = (headerTitle: React.ReactNode, isSheet: boolean) => (
    <form
      onSubmit={handleSave}
      className={
        isSheet
          ? 'flex-1 overflow-y-auto px-4 pt-2 pb-28 text-zinc-100 space-y-4'
          : 'w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl border border-white/[0.06] bg-[var(--bg-card)] p-6 text-zinc-100 shadow-2xl space-y-4'
      }
    >
      <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-white/[0.06]">
        <div className="min-w-0">
          {headerTitle}
          <p className="text-xs text-zinc-400 mt-0.5">
            كل الإعدادات والقياسات محفوظة سحابياً — الأولوية لتحديثها عبر شات Gemini مع كامل الحرية اليدوية من هنا
          </p>
        </div>
        <button
          type="button"
          onClick={handleClose}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-zinc-400 hover:bg-white/[0.06] hover:text-white transition-colors cursor-pointer shrink-0"
          aria-label="إغلاق"
        >
          <X strokeWidth={1.75} className="w-5 h-5" />
        </button>
      </div>

      <HydrationAndSleepSection
        draft={draft}
        rawInputs={rawInputs}
        setRawInputs={setRawInputs}
        updateDraft={updateDraft}
        handleNumericChange={handleNumericChange}
        handleNumericBlur={handleNumericBlur}
        onSaveProfile={onSaveProfile}
      />

      <PrayerSettingsSection
        draft={draft}
        rawInputs={rawInputs}
        updateDraft={updateDraft}
        handleNumericChange={handleNumericChange}
        handleNumericBlur={handleNumericBlur}
        isMobile={isMobile}
        includePrayerAnchors={includePrayerAnchors}
        onToggleIncludePrayerAnchors={onToggleIncludePrayerAnchors}
        adhanOverrideSilent={adhanOverrideSilent}
        onToggleAdhanOverrideSilent={onToggleAdhanOverrideSilent}
        isFridayMode={isFridayMode}
        onToggleFridayMode={onToggleFridayMode}
        includeBiweeklyPcCleanup={includeBiweeklyPcCleanup}
        onToggleBiweeklyPcCleanup={onToggleBiweeklyPcCleanup}
        onDetectGpsLocation={onDetectGpsLocation}
        isDetectingGps={isDetectingGps}
      />

      <SanctuaryGpsMemorySection
        sunlightSettings={sunlightSettings}
        onUpdateSunlightSettings={onUpdateSunlightSettings}
        memories={memories}
        onAddMemory={onAddMemory}
        onUpdateMemory={onUpdateMemory}
        onDeleteMemory={onDeleteMemory}
      />

      <section className="rounded-2xl border border-white/[0.06] bg-[var(--bg-surface)] p-4 space-y-3 text-xs">
        <ScheduleAndAudioSection
          draft={draft}
          updateDraft={updateDraft}
          calendarConnected={calendarConnected}
          onGoogleSignOut={onGoogleSignOut}
          onClose={onClose}
          soundRepeats={soundRepeats}
          onUpdateSoundRepeat={onUpdateSoundRepeat}
          onTriggerTaskAlert={onTriggerTaskAlert}
          activeBrandLogo={activeBrandLogo}
          onOpenLogoPicker={onOpenLogoPicker}
        />
        <CloudBackupCapsuleSection
          isMobile={isMobile}
          calendarConnected={calendarConnected}
          googleDriveSynced={googleDriveSynced}
          onSyncGoogleDriveNow={onSyncGoogleDriveNow}
          isSyncingGoogleDrive={isSyncingGoogleDrive}
          onExportBackupJson={onExportBackupJson}
          onImportBackupJson={onImportBackupJson}
          capsulePrefs={capsulePrefs}
          onChangeCapsulePrefs={onChangeCapsulePrefs}
        />
      </section>

      <GeminiApiKeySection isOpen={isOpen} />

      <ReadOnlyInfoSection
        draft={draft}
        previewPlan={previewPlan}
        extra={isAndroidNative() ? <AndroidPermissionsCard /> : null}
      />

      {dirtyBar}

      <LifeProfileModalFooter onCheckAppUpdates={onCheckAppUpdates} />
    </form>
  );

  // Viewport-pinned (portaled out of the scroll container and drawer transform) so it stays reachable at any scroll position.
  const dirtyBar = createPortal(
    <AnimatePresence>
      {isDirty && (
        <m.div
          key="settings-dirty-bar"
          dir="rtl"
          initial={{ opacity: 0, y: 16, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 16, scale: 0.98 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
          className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[60] mx-auto max-w-md flex items-center gap-2 rounded-2xl border border-[#7FFFD4]/40 bg-black/80 backdrop-blur-xl p-2 shadow-[0_8px_30px_rgba(0,0,0,0.6)]"
        >
          <button
            type="button"
            onClick={handleBarCancel}
            className="flex-1 min-h-[44px] rounded-xl border border-white/[0.08] bg-[var(--bg-surface)] text-xs font-semibold text-zinc-300 hover:text-white cursor-pointer"
          >
            إلغاء
          </button>
          <button
            type="button"
            onClick={handleBarSave}
            className="flex-1 min-h-[44px] rounded-xl bg-[var(--dr-aqua)] text-black text-xs font-bold hover:bg-[var(--dr-aqua-strong)] cursor-pointer"
          >
            حفظ
          </button>
        </m.div>
      )}
    </AnimatePresence>,
    document.body
  );

  return (
    <LifeProfileModalShell
      isOpen={isOpen}
      isMobileViewport={isMobileViewport}
      onClose={handleClose}
      renderFormContent={renderFormContent}
    />
  );
};
