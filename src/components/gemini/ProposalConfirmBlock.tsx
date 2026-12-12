import React from 'react';
import { Check, Loader2, X } from 'lucide-react';
import { GlassButton } from '../ui/GlassButton';
import { FluentEmoji } from '../FluentEmoji';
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

type PendingProposal = NonNullable<PersistedChatMessage['pendingProposal']>;
import { validateAndNormalizeSettingsPatch } from '../../utils/settingsPatchValidator';
import { ProposalActionLists } from './ProposalActionLists';
import { saveCorrectionMemory } from '../../ai/memoryStore';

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

  return (
    <div dir="rtl" className="mt-3 pt-3 border-t border-[var(--dr-aqua)]/30 space-y-2.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-bold text-[var(--dr-aqua)]">
          {hasSettingsInput ? 'تأكيد تعديل الإعدادات' : 'تأكيد التعديلات'} ({totalProposalCount})
        </span>
        <span
          className={`text-xs font-medium ${
            proposal.status === 'confirmed'
              ? 'text-[var(--dr-success)]'
              : proposal.status === 'cancelled'
                ? 'text-[var(--text-muted)]'
                : 'text-[var(--text-muted)]'
          }`}
        >
          {proposal.status === 'confirmed'
            ? hasSettingsInput
              ? 'تم التطبيق ✓'
              : 'تم التنفيذ ✓'
            : proposal.status === 'cancelled'
              ? 'تم الإلغاء'
              : 'بانتظار موافقتك'}
        </span>
      </div>

      <p className="text-xs text-[var(--text-muted)]">{proposal.summaryAr}</p>

      {hasSettingsInput && (
        <div className="rounded-xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-black/40 [html.theme-sun_&]:bg-[var(--sun-hover)] px-3 py-2.5 space-y-2 text-xs">
          {displayedDiffs.length > 0 ? (
            <ul className="divide-y divide-white/10 [html.theme-sun_&]:divide-[var(--sun-hairline)]">
              {displayedDiffs.map((diff) => (
                <li key={diff.key} className="py-1.5 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[var(--text-primary)] font-medium">{diff.labelAr}:</span>
                  <span className="inline-flex items-center gap-1.5 font-mono-tabular">
                    <span className="text-[var(--text-muted)] line-through decoration-current/60">{diff.beforeDisplay}</span>
                    <span className="text-[var(--text-muted)]">←</span>
                    <span className="text-[var(--dr-aqua)] font-semibold">{diff.afterDisplay}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="text-[var(--text-muted)]">لا توجد تغييرات فعلية جديدة لتطبيقها.</div>
          )}
          {displayedWarnings.length > 0 && (
            <div className="pt-1 border-t border-amber-400/20 text-amber-300 space-y-0.5">
              {displayedWarnings.map((w, idx) => <div key={`warn-${idx}`}><FluentEmoji emoji="⚠️" size={13} className="align-[-2px] me-1" />{w}</div>)}
            </div>
          )}
          {displayedErrors.length > 0 && (
            <div className="pt-1 border-t border-rose-400/20 text-rose-300 space-y-0.5">
              {displayedErrors.map((errMsg, idx) => <div key={`err-${idx}`}><FluentEmoji emoji="⛔" size={13} className="align-[-2px] me-1" />{errMsg}</div>)}
            </div>
          )}
        </div>
      )}

      {needsAuth && proposal.status === 'pending' && proposal.actions.length > 0 && (
        <p className="text-xs text-amber-300">
          ملاحظة: لتعديل Google Calendar الفعلي، سجّل الدخول بحساب Google أولاً.
        </p>
      )}

      <ProposalActionLists proposal={proposal} language={language} />

      {proposal.status === 'pending' && (
        <div className="flex items-center gap-2 pt-1">
          <GlassButton
            variant="primary"
            size="md"
            disabled={
              executingProposalId === msgId ||
              (hasSettingsInput &&
                displayedErrors.length > 0 &&
                displayedDiffs.length === 0 &&
                proposal.actions.length === 0 &&
                (proposal.taskActions?.length ?? 0) === 0 &&
                (proposal.medicationActions?.length ?? 0) === 0 &&
                (proposal.creativeActions?.length ?? 0) === 0 &&
                (proposal.habitActions?.length ?? 0) === 0 &&
                (proposal.memoryActions?.length ?? 0) === 0)
            }
            onClick={() =>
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
            className="flex-1 sm:min-h-[40px] text-xs"
          >
            {executingProposalId === msgId ? <Loader2 strokeWidth={1.75} className="w-4 h-4 animate-spin" /> : <Check strokeWidth={1.75} className="w-4 h-4" />}
            <span>
              {hasSettingsInput || (proposal.habitActions?.length ?? 0) > 0 ? 'تطبيق التغييرات' : 'تأكيد وتنفيذ'}
            </span>
          </GlassButton>
          <button
            type="button"
            onClick={() => onCancel(msgId)}
            className="min-h-[44px] sm:min-h-[40px] py-2 px-4 rounded-xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-white/10 [html.theme-sun_&]:hover:bg-[var(--sun-hover)] flex items-center gap-1 cursor-pointer transition-colors"
          >
            <X strokeWidth={1.75} className="w-4 h-4" />
            <span>إلغاء</span>
          </button>
        </div>
      )}
      {proposal.status === 'cancelled' && (
        <button
          type="button"
          disabled={correctionSaved}
          onClick={() => setCorrectionSaved(saveCorrectionMemory(proposal.summaryAr) !== null)}
          className="min-h-[44px] sm:min-h-[40px] px-3 py-1.5 rounded-xl border border-[var(--dr-aqua)]/30 text-xs text-[var(--dr-aqua)] hover:bg-white/10 [html.theme-sun_&]:hover:bg-[var(--sun-hover)] cursor-pointer disabled:opacity-60 transition-colors"
        >
          {correctionSaved ? 'تم الحفظ ✓' : 'تذكّر هذا التعديل كقاعدة؟'}
        </button>
      )}
    </div>
  );
};
