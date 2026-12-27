import React, { useMemo, useState } from 'react';
import { haptic } from '../services/hapticBridge';
import { computeProfilePreviewPlan } from './lifeProfile/computePreviewPlan';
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

  const previewPlan = useMemo(
    () => computeProfilePreviewPlan(draft, prayers, { travelActive: props.travelActive }),
    [draft, prayers, props.travelActive],
  );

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
          ? `flex-1 overflow-y-auto px-5 pt-2 ${isDirty ? 'pb-24' : 'pb-6'} text-ink space-y-3`
          : 'w-full max-w-3xl h-[min(84dvh,calc(100dvh-36px-var(--dr-alert-h,0px)))] flex flex-col overflow-hidden rounded-2xl border border-hairline bg-[var(--dr-modal-surface)] p-5 text-ink shadow-2xl gap-3'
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

      {!pendingExit && (
        <SettingsDirtyBar
          show={isDirty}
          onCancel={() => { haptic('tick'); discardDraft(); }}
          onSave={() => { haptic('click'); commitDraft(); }}
        />
      )}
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
