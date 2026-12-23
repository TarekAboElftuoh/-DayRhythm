import React from 'react';
import { CircleAlert, TriangleAlert, Check, LoaderCircle, X } from 'lucide-react';
import { GlassButton } from '../ui/GlassButton';
import type { PersistedChatMessage, SettingsDiffItem } from '../../types/dayrhythm';

type PendingProposal = NonNullable<PersistedChatMessage['pendingProposal']>;

export const ProposalSettingsDiffPanel: React.FC<{
  displayedDiffs: SettingsDiffItem[];
  displayedWarnings: string[];
  displayedErrors: string[];
}> = ({ displayedDiffs, displayedWarnings, displayedErrors }) => (
  <div className="rounded-xl border border-hairline bg-veil/40 sun:bg-[var(--sun-hover)] px-3 py-2.5 space-y-2 text-xs">
    {displayedDiffs.length > 0 ? (
      <ul className="divide-y divide-hairline">
        {displayedDiffs.map((diff) => (
          <li key={diff.key} className="py-1.5 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-2">
            <span className="text-ink font-medium">{diff.labelAr}:</span>
            <span className="inline-flex items-center gap-1.5 font-mono-tabular">
              <span className="text-[var(--text-muted)] line-through decoration-current/60"><bdi>{diff.beforeDisplay}</bdi></span>
              <span className="text-[var(--text-muted)]" aria-hidden="true">←</span>
              <span className="text-[var(--dr-aqua)] font-semibold"><bdi>{diff.afterDisplay}</bdi></span>
            </span>
          </li>
        ))}
      </ul>
    ) : (
      <div className="text-[var(--text-muted)]">لا توجد تغييرات جديدة لتطبيقها</div>
    )}
    {displayedWarnings.length > 0 && (
      <div className="pt-1 border-t border-amber-400/20 text-amber-300 sun:text-amber-700 space-y-1">
        {displayedWarnings.map((w, idx) => (
          <div key={`warn-${idx}`} className="flex items-start gap-1.5">
            <TriangleAlert strokeWidth={1.75} className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{w}</span>
          </div>
        ))}
      </div>
    )}
    {displayedErrors.length > 0 && (
      <div className="pt-1 border-t border-rose-400/20 text-rose-300 sun:text-rose-700 space-y-1">
        {displayedErrors.map((errMsg, idx) => (
          <div key={`err-${idx}`} className="flex items-start gap-1.5">
            <CircleAlert strokeWidth={1.75} className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{errMsg}</span>
          </div>
        ))}
      </div>
    )}
  </div>
);

export const ProposalFooterActions: React.FC<{
  proposal: PendingProposal;
  hasSettingsInput: boolean;
  isExecuting: boolean;
  confirmDisabled: boolean;
  correctionSaved: boolean;
  isMemorySuggestion?: boolean;
  onConfirmClick: () => void;
  onCancelClick: () => void;
  onSaveCorrection: () => void;
}> = ({
  proposal,
  hasSettingsInput,
  isExecuting,
  confirmDisabled,
  correctionSaved,
  isMemorySuggestion = false,
  onConfirmClick,
  onCancelClick,
  onSaveCorrection,
}) => (
  <>
    {proposal.status === 'pending' && (
      <div className="flex items-center gap-2 pt-1">
        <GlassButton
          variant="primary"
          size="md"
          disabled={confirmDisabled}
          onClick={onConfirmClick}
          className="flex-1 sm:min-h-[40px] text-xs"
        >
          {isExecuting ? (
            <LoaderCircle strokeWidth={1.75} className="w-4 h-4 animate-spin" aria-hidden="true" />
          ) : (
            <Check strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" />
          )}
          <span>
            {isMemorySuggestion ? 'حفظ' : hasSettingsInput || (proposal.habitActions?.length ?? 0) > 0 ? 'تطبيق التغييرات' : 'تأكيد وتنفيذ'}
          </span>
        </GlassButton>
        <button
          type="button"
          onClick={onCancelClick}
          className="dr-press min-h-[44px] sm:min-h-[40px] py-2 px-4 rounded-xl border border-hairline bg-[var(--bg-surface)] text-xs text-[var(--text-muted)] hover:text-ink hover:bg-ink/10 sun:hover:bg-[var(--sun-hover)] flex items-center gap-1 cursor-pointer"
        >
          <X strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" />
          <span>{isMemorySuggestion ? 'لأ' : 'إلغاء'}</span>
        </button>
      </div>
    )}
    {proposal.status === 'cancelled' && !isMemorySuggestion && (
      <button
        type="button"
        disabled={correctionSaved}
        onClick={onSaveCorrection}
        className="dr-press dr-press--chip inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[40px] px-3 py-1.5 rounded-xl border border-[var(--dr-aqua)]/30 text-xs text-[var(--dr-aqua)] hover:bg-ink/10 sun:hover:bg-[var(--sun-hover)] cursor-pointer disabled:opacity-60"
      >
        {correctionSaved && <Check strokeWidth={1.75} className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
        <span>{correctionSaved ? 'تم الحفظ' : 'حفظ هذا التعديل كقاعدة'}</span>
      </button>
    )}
  </>
);
