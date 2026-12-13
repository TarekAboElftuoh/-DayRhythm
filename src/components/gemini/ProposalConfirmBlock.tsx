import React from 'react';
import { Check } from 'lucide-react';
import type {
  AppLanguage,
  AppSettingsPatch,
  CalendarActionProposal,
  CreativeActivityActionProposal,
  HabitActionProposal,
  LifeProfile,
  MedicationActionProposal,
  MemoryActionProposal,
  PersistedChatMessage,
  SettingsPatchProposal,
  SettingsSnapshotContext,
  TaskActionProposal,
} from '../../types/dayrhythm';
import { validateAndNormalizeSettingsPatch } from '../../utils/settingsPatchValidator';
import { ProposalActionLists } from './ProposalActionLists';
import { ProposalFooterActions, ProposalSettingsDiffPanel } from './ProposalConfirmParts';
import { saveCorrectionMemory } from '../../ai/memoryStore';

export { ProposalFooterActions, ProposalSettingsDiffPanel } from './ProposalConfirmParts';

type PendingProposal = NonNullable<PersistedChatMessage['pendingProposal']>;

export const ProposalConfirmBlock: React.FC<{
  msgId: string;
  proposal: PendingProposal;
  lifeProfile: LifeProfile;
  currentSettingsSnapshot?: SettingsSnapshotContext;
  needsAuth: boolean;
  language: AppLanguage;
  executingProposalId: string | null;
  onConfirm: (
    msgId: string,
    actions: CalendarActionProposal[],
    taskActions: TaskActionProposal[],
    medicationActions: MedicationActionProposal[],
    creativeActions: CreativeActivityActionProposal[],
    profileUpdates?: Partial<LifeProfile>,
    memoryActions?: MemoryActionProposal[],
    appSettings?: AppSettingsPatch,
    settingsPatchProposal?: SettingsPatchProposal,
    habitActions?: HabitActionProposal[]
  ) => void;
  onCancel: (msgId: string) => void;
}> = ({
  msgId,
  proposal,
  lifeProfile,
  currentSettingsSnapshot,
  needsAuth,
  language,
  executingProposalId,
  onConfirm,
  onCancel,
}) => {
  const hasSettingsInput = Boolean(
    proposal.settingsPatchProposal || proposal.profileUpdates || proposal.appSettings
  );
  const settingsValidation = hasSettingsInput
    ? validateAndNormalizeSettingsPatch(
        lifeProfile,
        proposal.settingsPatchProposal?.patch ?? {
          ...(proposal.profileUpdates ?? {}),
          ...(proposal.appSettings ?? {}),
        },
        currentSettingsSnapshot
      )
    : null;
  const displayedDiffs =
    proposal.settingsPatchProposal?.diffs && proposal.settingsPatchProposal.diffs.length > 0
      ? proposal.settingsPatchProposal.diffs
      : settingsValidation?.diffs ?? [];
  const displayedWarnings =
    proposal.settingsPatchProposal?.warnings ?? settingsValidation?.warnings ?? [];
  const displayedErrors =
    proposal.settingsPatchProposal?.errors ?? settingsValidation?.errors ?? [];
  const [correctionSaved, setCorrectionSaved] = React.useState(false);
  const totalProposalCount =
    proposal.actions.length +
    (proposal.taskActions?.length ?? 0) +
    (proposal.medicationActions?.length ?? 0) +
    (proposal.creativeActions?.length ?? 0) +
    (displayedDiffs.length > 0 ? displayedDiffs.length : proposal.profileUpdates || proposal.appSettings ? 1 : 0) +
    (proposal.memoryActions?.length ?? 0);

  const confirmDisabled =
    executingProposalId === msgId ||
    (hasSettingsInput &&
      displayedErrors.length > 0 &&
      displayedDiffs.length === 0 &&
      proposal.actions.length === 0 &&
      (proposal.taskActions?.length ?? 0) === 0 &&
      (proposal.medicationActions?.length ?? 0) === 0 &&
      (proposal.creativeActions?.length ?? 0) === 0 &&
      (proposal.habitActions?.length ?? 0) === 0 &&
      (proposal.memoryActions?.length ?? 0) === 0);

  return (
    <div dir="rtl" className="mt-3 pt-3 border-t border-[var(--dr-aqua)]/30 space-y-2.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-bold text-[var(--dr-aqua)]">
          {hasSettingsInput ? 'تأكيد تعديل الإعدادات' : 'تأكيد التعديلات'} ({totalProposalCount})
        </span>
        <span
          className={`inline-flex items-center gap-1 text-xs font-medium ${
            proposal.status === 'confirmed'
              ? 'text-[var(--dr-success)]'
              : 'text-[var(--text-muted)]'
          }`}
        >
          {proposal.status === 'confirmed' && (
            <Check strokeWidth={1.75} className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          )}
          {proposal.status === 'confirmed'
            ? hasSettingsInput
              ? 'تم التطبيق'
              : 'تم التنفيذ'
            : proposal.status === 'cancelled'
              ? 'تم الإلغاء'
              : 'بانتظار موافقتك'}
        </span>
      </div>

      <p className="text-xs text-[var(--text-muted)]">{proposal.summaryAr}</p>

      {hasSettingsInput && (
        <ProposalSettingsDiffPanel
          displayedDiffs={displayedDiffs}
          displayedWarnings={displayedWarnings}
          displayedErrors={displayedErrors}
        />
      )}

      {needsAuth && proposal.status === 'pending' && proposal.actions.length > 0 && (
        <p className="text-xs text-amber-300 sun:text-amber-700">
          ملاحظة: لتعديل <bdi dir="ltr">Google Calendar</bdi> سجّل الدخول بحساب <bdi dir="ltr">Google</bdi> أولاً
        </p>
      )}

      <ProposalActionLists proposal={proposal} language={language} />

      <ProposalFooterActions
        proposal={proposal}
        hasSettingsInput={hasSettingsInput}
        isExecuting={executingProposalId === msgId}
        confirmDisabled={confirmDisabled}
        correctionSaved={correctionSaved}
        onConfirmClick={() =>
          onConfirm(
            msgId,
            proposal.actions,
            proposal.taskActions ?? [],
            proposal.medicationActions ?? [],
            proposal.creativeActions ?? [],
            proposal.profileUpdates,
            proposal.memoryActions ?? [],
            proposal.appSettings,
            proposal.settingsPatchProposal,
            proposal.habitActions ?? []
          )
        }
        onCancelClick={() => onCancel(msgId)}
        onSaveCorrection={() => setCorrectionSaved(saveCorrectionMemory(proposal.summaryAr) !== null)}
      />
    </div>
  );
};
