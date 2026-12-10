import React, { useMemo, useState } from 'react';
import { haptic } from '../services/hapticBridge';
import { computeDailyRhythmPlan } from '../engines/lifeRhythmEngine';
import { getDateIsoInTimeZone, getWeekdayInTimeZone } from '../engines/prayerEngine';
import { sleepContextFor } from '../app/sleepContext';
import { useIsMobileViewport, type LifeProfileModalProps } from './lifeProfile/types';
import { useLifeProfileDraft } from './lifeProfile/useLifeProfileDraft';
import { LifeProfileModalShell } from './lifeProfile/LifeProfileModalShell';
import { SettingsLayout } from './lifeProfile/SettingsLayout';
import { SettingsClosePrompt, SettingsDirtyBar } from './lifeProfile/SettingsPrompts';
import { useBackPressHandler } from '../utils/useBackPressHandler';

export type { LifeProfileModalProps };

export const LifeProfileModal: React.FC<LifeProfileModalProps> = (props) => {
  const { isOpen, onClose, profile, prayers, onSaveProfile } = props;
  const { draft, updateDraft, isDirty, discardDraft, commitDraft } = useLifeProfileDraft(profile, onSaveProfile);
  const isMobileViewport = useIsMobileViewport();
  /** Set while the save-or-discard question is open: what to run after closing. */
  const [pendingExit, setPendingExit] = useState<{ after?: () => void } | null>(null);

  const previewPlan = useMemo(() => {
    const todayW = getWeekdayInTimeZone(draft.currentTimeZone);
    const todayIso = getDateIsoInTimeZone(draft.currentTimeZone);
    // Away from home `prayers` belong to the trip, so home neighbor days must not mix in.
    const context = props.travelActive ? undefined : sleepContextFor({
      location: {
        id: 'profile_loc', nameAr: draft.currentCityName, nameEn: draft.currentCityName,
        lat: draft.currentLat, lng: draft.currentLng, tzOffsetHours: 2, timeZone: draft.currentTimeZone,
      },
      todayIso, timeZone: draft.currentTimeZone, adhanLeadMinutes: draft.adhanLeadMinutes,
    });
    return computeDailyRhythmPlan(draft, prayers, {
      ...context,
      todayIso,
      todayWeekday: todayW,
      tomorrowWeekday: (todayW + 1) % 7,
      fastingOverride: 'auto',
    });
  }, [draft, prayers, props.travelActive]);

  const leave = (after?: () => void) => {
    setPendingExit(null);
    onClose();
    after?.();
  };
  const requestExit = (after?: () => void) => {
    if (isDirty) setPendingExit({ after });
    else leave(after);
  };
  // Back answers the save-or-discard question with "keep editing" first.
  useBackPressHandler(isOpen, () => (pendingExit ? setPendingExit(null) : requestExit()));

  const renderFormContent = (headerTitle: React.ReactNode, isSheet: boolean) => (
    <form
      // Enter inside any field must never save or close on its own.
      onSubmit={(e) => e.preventDefault()}
      className={
        isSheet
          ? 'flex-1 overflow-y-auto px-4 pt-2 pb-28 text-zinc-100 space-y-4'
          : 'w-full max-w-3xl h-[min(680px,84dvh)] flex flex-col overflow-hidden rounded-2xl border border-white/[0.06] bg-[var(--bg-card)] p-6 text-zinc-100 shadow-2xl gap-4'
      }
    >
      <SettingsLayout
        p={props}
        draft={draft}
        updateDraft={updateDraft}
        previewPlan={previewPlan}
        headerTitle={headerTitle}
        onClose={() => requestExit()}
        onLeaveTo={requestExit}
        twoPane={!isSheet}
      />

      <SettingsDirtyBar
        show={isDirty}
        onCancel={() => { haptic('tick'); discardDraft(); }}
        onSave={() => { haptic('click'); commitDraft(); }}
      />
      {pendingExit && (
        <SettingsClosePrompt
          onSave={() => { haptic('click'); commitDraft(); leave(pendingExit.after); }}
          onDiscard={() => { haptic('tick'); discardDraft(); leave(pendingExit.after); }}
          onKeepEditing={() => setPendingExit(null)}
        />
      )}
    </form>
  );

  return (
    <LifeProfileModalShell
      isOpen={isOpen}
      isMobileViewport={isMobileViewport}
      dismissible={!isDirty}
      onClose={() => requestExit()}
      renderFormContent={renderFormContent}
    />
  );
};
