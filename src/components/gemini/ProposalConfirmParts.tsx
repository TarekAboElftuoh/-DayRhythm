import React, { useSyncExternalStore } from 'react';
import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
import { CircleAlert, TriangleAlert, Check, LoaderCircle, Undo2, X } from 'lucide-react';
import { GlassButton } from '../ui/GlassButton';
import type { PersistedChatMessage, SettingsDiffItem } from '../../types/dayrhythm';

import { rowKey, type ProposalSelection } from './proposalSelection';
import { getUndoEntry, runUndo, subscribeUndo } from '../../app/aiUndoLog';
import { isAiAccount } from '../../ai/memory/accountScope';

type PendingProposal = NonNullable<PersistedChatMessage['pendingProposal']>;

const fade = 'transition-opacity duration-200 motion-reduce:transition-none';
const rowHeight = 'transition-[min-height] duration-200 ease-out motion-reduce:transition-none';
export const NON_UNDOABLE_NOTE_AR = 'لا يمكن التراجع عن هذا التغيير';

/** A list row; with `selection` the whole row is the checkbox's 44px touch target. */
export const ProposalRow: React.FC<{
  list: string;
  index?: number;
  selection?: ProposalSelection;
  className: string;
  children: React.ReactNode;
}> = ({ list, index, selection, className, children }) => {
  if (!selection) return <li className={`${className} min-h-0 ${rowHeight}`}>{children}</li>;
  const key = index === undefined ? list : rowKey(list, index);
  const checked = !selection.deselected.has(key);
  return (
    <li className={`min-h-[44px] ${rowHeight}`}>
      <label className="flex items-center gap-1 min-h-[44px] cursor-pointer">
        <span className="w-11 h-11 -ms-3 shrink-0 flex items-center justify-center">
          <input
            type="checkbox"
            className="w-5 h-5 accent-[var(--dr-aqua)] cursor-pointer"
            checked={checked}
            disabled={selection.disabled}
            onChange={() => selection.toggle(key)}
          />
        </span>
        <div className={`${className} flex-1 min-w-0 ${fade} ${checked ? '' : 'opacity-50'}`}>{children}</div>
      </label>
    </li>
  );
};

/** Name and detail share a line only when both fit; otherwise the detail drops under the full name, so no name is ever cut. */
export const ProposalLine: React.FC<{
  icon: React.ReactNode;
  detail: React.ReactNode;
  detailClass?: string;
  children: React.ReactNode;
}> = ({ icon, detail, detailClass = 'text-[var(--dr-aqua)]', children }) => (
  <div className="flex items-start gap-1.5 text-xs">
    <span className="mt-px inline-flex shrink-0">{icon}</span>
    <div className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
      <span className="min-w-0 max-w-full font-medium text-ink [overflow-wrap:anywhere]">{children}</span>
      <span className={`max-w-full font-mono-tabular ${detailClass}`}>{detail}</span>
    </div>
  </div>
);

/** One tap reverts what this card wrote. Says up front when only part or none of it can be reverted. */
export const ProposalUndoBar: React.FC<{ msgId: string; showUnavailableNote?: boolean }> = ({
  msgId,
  showUnavailableNote = false,
}) => {
  const read = () => getUndoEntry(msgId);
  const entry = useSyncExternalStore(subscribeUndo, read, read);
  const hasUndo = Boolean(entry && isAiAccount(entry.account) && (entry.steps.length > 0 || entry.undone > 0));
  if (!hasUndo) {
    if (!showUnavailableNote) return null;
    return (
      <div className="flex items-center min-h-[44px] text-xs text-[var(--text-muted)]">
        <span>{NON_UNDOABLE_NOTE_AR}</span>
      </div>
    );
  }
  const { state, total, undone, steps, error } = entry!;
  const count = (n: number) => <><bdi dir="ltr">{n}</bdi> من <bdi dir="ltr">{total}</bdi></>;
  return (
    <div className="flex items-center justify-between gap-2 min-h-[44px] text-xs" aria-live="polite">
      <span className={error ? 'text-rose-300 sun:text-rose-700' : 'text-[var(--text-muted)]'}>
        {error ?? (state === 'done'
          ? undone === total ? 'تم التراجع' : <>تم التراجع عن {count(undone)} فقط</>
          : steps.length + undone < total ? <>يمكن التراجع عن {count(steps.length + undone)}</> : null)}
      </span>
      {state !== 'done' && (
        <button
          type="button"
          disabled={state === 'running'}
          onClick={() => void runUndo(msgId)}
          className="dr-press min-h-[44px] min-w-[44px] px-4 rounded-xl border border-hairline bg-[var(--bg-surface)] text-ink hover:bg-ink/10 sun:hover:bg-[var(--sun-hover)] inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-60"
        >
          {state === 'running'
            ? <LoaderCircle strokeWidth={1.75} className="w-4 h-4 animate-spin" aria-hidden="true" />
            : <Undo2 strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" />}
          <span>تراجع</span>
        </button>
      )}
    </div>
  );
};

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
  msgId?: string;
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
  msgId,
  proposal,
  hasSettingsInput,
  isExecuting,
  confirmDisabled,
  correctionSaved,
  isMemorySuggestion = false,
  onConfirmClick,
  onCancelClick,
  onSaveCorrection,
}) => {
  const reduced = !!useReducedMotion();
  const swapTransition = reduced ? { duration: 0 } : { duration: 0.16, ease: 'easeOut' as const };
  const slotKey = proposal.status === 'pending'
    ? 'pending'
    : proposal.status === 'confirmed'
      ? 'confirmed'
      : !isMemorySuggestion ? 'cancelled' : 'empty';
  return (
    <div className="min-h-[44px] pt-1">
      <AnimatePresence mode="wait" initial={false}>
        {slotKey === 'pending' && (
          <m.div key="pending" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={swapTransition} className="flex items-center gap-2">
            <GlassButton
              variant="primary"
              size="md"
              disabled={confirmDisabled}
              onClick={onConfirmClick}
              className="flex-1 pointer-fine:sm:min-h-[40px] text-xs"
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
              className="dr-press min-h-[44px] pointer-fine:sm:min-h-[40px] py-2 px-4 rounded-xl border border-hairline bg-[var(--bg-surface)] text-xs text-[var(--text-muted)] hover:text-ink hover:bg-ink/10 sun:hover:bg-[var(--sun-hover)] flex items-center gap-1 cursor-pointer"
            >
              <X strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" />
              <span>{isMemorySuggestion ? 'لأ' : 'إلغاء'}</span>
            </button>
          </m.div>
        )}
        {slotKey === 'confirmed' && msgId && !isExecuting && (
          <m.div key="confirmed" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={swapTransition}>
            <ProposalUndoBar msgId={msgId} showUnavailableNote />
          </m.div>
        )}
        {slotKey === 'cancelled' && (
          <m.div key="cancelled" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={swapTransition}>
            <button
              type="button"
              disabled={correctionSaved}
              onClick={onSaveCorrection}
              className="dr-press dr-press--chip inline-flex items-center gap-1.5 min-h-[44px] pointer-fine:sm:min-h-[40px] px-3 py-1.5 rounded-xl border border-[var(--dr-aqua)]/30 text-xs text-[var(--dr-aqua)] hover:bg-ink/10 sun:hover:bg-[var(--sun-hover)] cursor-pointer disabled:opacity-60"
            >
              {correctionSaved && <Check strokeWidth={1.75} className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
              <span>{correctionSaved ? 'تم الحفظ' : 'لا تقترح هذا مرة أخرى'}</span>
            </button>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
};
