import React, { useMemo, useState } from 'react';
import { haptic } from '../services/hapticBridge';
import { computeDailyRhythmPlan } from '../engines/lifeRhythmEngine';
import { getWeekdayInTimeZone } from '../engines/prayerEngine';
import { useIsMobileViewport, type LifeProfileModalProps } from './lifeProfile/types';
import { useLifeProfileDraft } from './lifeProfile/useLifeProfileDraft';
import { LifeProfileModalShell } from './lifeProfile/LifeProfileModalShell';
import { SettingsLayout } from './lifeProfile/SettingsLayout';
import { SettingsClosePrompt, SettingsDirtyBar } from './lifeProfile/SettingsPrompts';

export type { LifeProfileModalProps };

export const LifeProfileModal: React.FC<LifeProfileModalProps> = (props) => {
  const { isOpen, onClose, profile, prayers, onSaveProfile } = props;
  const { draft, updateDraft, isDirty, discardDraft, commitDraft } = useLifeProfileDraft(profile, onSaveProfile);
  const isMobileViewport = useIsMobileViewport();
  /** Set while the save-or-discard question is open: what to run after closing. */
  const [pendingExit, setPendingExit] = useState<{ after?: () => void } | null>(null);

  const previewPlan = useMemo(() => {
    const todayW = getWeekdayInTimeZone(draft.currentTimeZone);
    return computeDailyRhythmPlan(draft, prayers, {
      todayWeekday: todayW,
      tomorrowWeekday: (todayW + 1) % 7,
      fastingOverride: 'auto',
    });
  }, [draft, prayers]);

  const leave = (after?: () => void) => {
    setPendingExit(null);
    onClose();
    after?.();
  };
  const requestExit = (after?: () => void) => {
    if (isDirty) setPendingExit({ after });
    else leave(after);
  };

  const renderFormContent = (headerTitle: React.ReactNode, isSheet: boolean) => (
    <form
      // Enter inside any field must never save or close on its own.
      onSubmit={(e) => e.preventDefault()}
      className={
        isSheet
          ? 'flex-1 overflow-y-auto px-4 pt-2 pb-28 text-zinc-100 space-y-4'
          : 'w-full max-w-4xl h-[min(92dvh,760px)] flex flex-col overflow-hidden rounded-2xl border border-white/[0.06] bg-[var(--bg-card)] p-6 text-zinc-100 shadow-2xl gap-4'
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
