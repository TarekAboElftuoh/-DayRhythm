import React from 'react';
import { Check } from 'lucide-react';
import type {
  AppLanguage,
  LifeProfile,
  PendingProposal,
  SettingsSnapshotContext,
} from '../../types/dayrhythm';
import { countProposalItems } from '../../services/geminiSanitizer/proposalPayload';
import { validateAndNormalizeSettingsPatch } from '../../utils/settingsPatchValidator';
import { ProposalActionLists } from './ProposalActionLists';
import { ProposalFooterActions, ProposalSettingsDiffPanel } from './ProposalConfirmParts';
import { saveCorrectionMemory } from '../../ai/memoryStore';
import { extractMemorySuggestion, refuseMemorySuggestion } from '../../ai/memory/suggestions';

export { ProposalFooterActions, ProposalSettingsDiffPanel } from './ProposalConfirmParts';

export const ProposalConfirmBlock: React.FC<{
  msgId: string;
  proposal: PendingProposal;
  lifeProfile: LifeProfile;
  currentSettingsSnapshot?: SettingsSnapshotContext;
  needsAuth: boolean;
  language: AppLanguage;
  executingProposalId: string | null;
  onConfirm: (msgId: string, proposal: PendingProposal) => void;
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
  const isMemorySuggestion = extractMemorySuggestion(proposal) !== null;
  const totalProposalCount = countProposalItems(proposal, displayedDiffs.length || undefined);

  const confirmDisabled =
    executingProposalId === msgId ||
    (hasSettingsInput &&
      displayedErrors.length > 0 &&
      displayedDiffs.length === 0 &&
      countProposalItems(proposal, 0) === 0);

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
        isMemorySuggestion={isMemorySuggestion}
        onConfirmClick={() => onConfirm(msgId, proposal)}
        onCancelClick={() => { refuseMemorySuggestion(proposal); onCancel(msgId); }}
        onSaveCorrection={() => setCorrectionSaved(saveCorrectionMemory(proposal.summaryAr) !== null)}
      />
    </div>
  );
};
