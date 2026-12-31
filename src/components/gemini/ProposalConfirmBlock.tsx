import React from 'react';
import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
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
import { NON_UNDOABLE_NOTE_AR, ProposalFooterActions, ProposalRow, ProposalSettingsDiffPanel } from './ProposalConfirmParts';
import { countSelectableRows, selectProposal, SETTINGS_ROW, toggleRow } from './proposalSelection';
import { hasUndoableProposalAction } from './proposalUndoability';
import { getUndoEntry, subscribeUndo } from '../../app/aiUndoLog';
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
  const [deselected, setDeselected] = React.useState<ReadonlySet<string>>(() => new Set());
  const selected = selectProposal(proposal, deselected);
  const rowCount = countSelectableRows(proposal);
  const selectedRows = countSelectableRows(selected);
  // A single change needs no checkbox: cancel already covers it.
  const selection = proposal.status === 'pending' && rowCount > 1
    ? {
        deselected,
        toggle: (key: string) => setDeselected((prev) => toggleRow(prev, key)),
        disabled: executingProposalId === msgId,
      }
    : undefined;
  const settingsSelected = proposal.status !== 'pending' || !deselected.has(SETTINGS_ROW);
  const totalProposalCount = countProposalItems(selected, settingsSelected ? displayedDiffs.length || undefined : 0);

  const confirmDisabled =
    executingProposalId === msgId ||
    (selection !== undefined && selectedRows === 0) ||
    (hasSettingsInput &&
      settingsSelected &&
      displayedErrors.length > 0 &&
      displayedDiffs.length === 0 &&
      countProposalItems(selected, 0) === 0);

  const readUndo = () => getUndoEntry(msgId);
  const undoEntry = React.useSyncExternalStore(subscribeUndo, readUndo, readUndo);
  const undone = proposal.status === 'confirmed' && undoEntry?.state === 'done' && undoEntry.undone === undoEntry.total;
  const reduced = !!useReducedMotion();
  const collapseMotion = {
    initial: { height: 0, opacity: 0 },
    animate: { height: 'auto', opacity: 1 },
    exit: { height: 0, opacity: 0 },
    transition: reduced ? { duration: 0 } : { duration: 0.2, ease: [0.22, 1, 0.36, 1] as const },
  };
  const showPendingNonUndoable = proposal.status === 'pending' && totalProposalCount > 0 && !hasUndoableProposalAction(selected);

  return (
    <div dir="rtl" className="mt-3 pt-3 border-t border-[var(--dr-aqua)]/30 space-y-2.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-bold text-[var(--dr-aqua)]">
          {hasSettingsInput ? 'تأكيد تعديل الإعدادات' : 'تأكيد التعديلات'} (<bdi dir="ltr">{totalProposalCount}</bdi>)
        </span>
        <span
          className={`inline-flex items-center gap-1 text-xs font-medium ${
            proposal.status === 'confirmed' && !undone
              ? 'text-[var(--dr-success)]'
              : 'text-[var(--text-muted)]'
          }`}
        >
          {proposal.status === 'confirmed' && !undone && (
            <Check strokeWidth={1.75} className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          )}
          {undone ? 'تم التراجع' : proposal.status === 'confirmed'
            ? hasSettingsInput
              ? 'تم التطبيق'
              : 'تم التنفيذ'
            : proposal.status === 'cancelled'
              ? 'تم الإلغاء'
              : 'بانتظار موافقتك'}
        </span>
      </div>

      <p className="text-xs text-[var(--text-muted)] break-words">{proposal.summaryAr}</p>

      <AnimatePresence initial={false}>
        {hasSettingsInput && selection && (
          <m.div key="settings-row" {...collapseMotion} className="overflow-hidden">
            <ul className="text-xs">
              <ProposalRow list={SETTINGS_ROW} selection={selection} className="text-ink font-medium">
                تعديلات الإعدادات
              </ProposalRow>
            </ul>
          </m.div>
        )}
      </AnimatePresence>

      {hasSettingsInput && (
        <ProposalSettingsDiffPanel
          displayedDiffs={displayedDiffs}
          displayedWarnings={displayedWarnings}
          displayedErrors={displayedErrors}
        />
      )}

      <AnimatePresence initial={false}>
        {needsAuth && proposal.status === 'pending' && proposal.actions.length > 0 && (
          <m.p key="auth-note" {...collapseMotion} className="overflow-hidden text-xs text-amber-300 sun:text-amber-700">
            ملاحظة: لتعديل <bdi dir="ltr">Google Calendar</bdi> سجّل الدخول بحساب <bdi dir="ltr">Google</bdi> أولاً
          </m.p>
        )}
      </AnimatePresence>

      <ProposalActionLists proposal={proposal} language={language} selection={selection} />

      <AnimatePresence initial={false}>
        {selection && (
          <m.p key="sel-count" {...collapseMotion} className="overflow-hidden text-xs text-[var(--text-muted)]" aria-live="polite">
            {selectedRows === 0 ? 'اختر عنصراً واحداً على الأقل' : <>المحدد <bdi dir="ltr">{selectedRows}</bdi> من <bdi dir="ltr">{rowCount}</bdi></>}
          </m.p>
        )}
      </AnimatePresence>

      <AnimatePresence initial={false}>
        {showPendingNonUndoable && (
          <m.p key="no-undo" {...collapseMotion} className="overflow-hidden text-[11px] text-[var(--text-muted)]">
            {NON_UNDOABLE_NOTE_AR}
          </m.p>
        )}
      </AnimatePresence>

      <ProposalFooterActions
        msgId={msgId}
        proposal={proposal}
        hasSettingsInput={hasSettingsInput}
        isExecuting={executingProposalId === msgId}
        confirmDisabled={confirmDisabled}
        correctionSaved={correctionSaved}
        isMemorySuggestion={isMemorySuggestion}
        onConfirmClick={() => onConfirm(msgId, selected)}
        onCancelClick={() => { refuseMemorySuggestion(proposal); onCancel(msgId); }}
        onSaveCorrection={() => setCorrectionSaved(saveCorrectionMemory(proposal.summaryAr) !== null)}
      />
    </div>
  );
};
