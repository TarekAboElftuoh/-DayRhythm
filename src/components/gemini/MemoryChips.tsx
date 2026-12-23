import React from 'react';
import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
import { Check, LoaderCircle, SlidersHorizontal, Trash2, X } from 'lucide-react';
import type { MemoryActionProposal, MemoryItem, PendingProposal } from '../../types/dayrhythm';
import { MEMORY_CATEGORY_LABELS } from '../../engines/lifeRhythmEngine';
import { refuseMemorySuggestion } from '../../ai/memory/suggestions';
import { countProposalItems } from '../../services/geminiSanitizer/proposalPayload';
import { GlassButton } from '../ui/GlassButton';
import { AssistantMemoryControls } from './AssistantMemoryControls';

/** True when a pending proposal contains only memory actions (no schedule/task/settings ops). */
export function isMemoryOnlyProposal(proposal: PendingProposal): boolean {
  const count = proposal.memoryActions?.length ?? 0;
  return count > 0 && countProposalItems(proposal) === count;
}

function formatSuggestionPrompt(action: MemoryActionProposal): string {
  if (action.operation === 'remove') return `أنسى: «${action.ruleText}»؟`;
  if (action.operation === 'update') return `تحديث: «${action.ruleText}»؟`;
  return `أفتكر: «${action.ruleText}»؟`;
}

function formatConfirmedText(actions: MemoryActionProposal[]): string {
  if (actions.every((a) => a.operation === 'remove')) return 'تم الحذف من الذاكرة';
  if (actions.every((a) => a.operation === 'update')) return 'تم تحديث الذاكرة';
  return 'تم الحفظ في الذاكرة';
}

export const MemorySuggestionChips: React.FC<{
  msgId: string;
  proposal: PendingProposal;
  isExecuting: boolean;
  onConfirm: (msgId: string, proposal: PendingProposal) => void;
  onCancel: (msgId: string) => void;
}> = ({ msgId, proposal, isExecuting, onConfirm, onCancel }) => {
  const reduce = useReducedMotion();
  const actions = proposal.memoryActions ?? [];
  if (actions.length === 0) return null;

  const isRemoveOnly = actions.every((a) => a.operation === 'remove');
  const enterAnim = reduce
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.16 } }
    : { initial: { opacity: 0, y: 4 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -2 }, transition: { duration: 0.18 } };

  return (
    <div dir="rtl" className="mt-2.5 border-t border-hairline pt-2.5">
      <AnimatePresence mode="wait" initial={false}>
        {proposal.status === 'pending' ? (
          <m.div
            key="pending"
            {...enterAnim}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hairline bg-[var(--bg-surface)] px-3 py-2 text-xs"
          >
            <div className="min-w-0 flex-1 space-y-1">
              {actions.map((action, idx) => (
                <p key={`${action.operation}-${idx}`} className="leading-snug text-ink">
                  <bdi>{formatSuggestionPrompt(action)}</bdi>
                </p>
              ))}
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <GlassButton
                variant="primary"
                size="sm"
                disabled={isExecuting}
                onClick={() => onConfirm(msgId, proposal)}
                className="min-h-[44px] sm:min-h-[34px] px-3 text-xs"
              >
                {isExecuting ? (
                  <LoaderCircle strokeWidth={1.75} className="size-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Check strokeWidth={1.75} className="size-3.5" aria-hidden="true" />
                )}
                <span>{isRemoveOnly ? 'تأكيد' : 'حفظ'}</span>
              </GlassButton>
              <GlassButton
                variant="ghost"
                size="sm"
                disabled={isExecuting}
                onClick={() => {
                  refuseMemorySuggestion(proposal);
                  onCancel(msgId);
                }}
                className="min-h-[44px] sm:min-h-[34px] px-2.5 text-xs text-[var(--text-muted)]"
              >
                <X strokeWidth={1.75} className="size-3.5" aria-hidden="true" />
                <span>لأ</span>
              </GlassButton>
            </div>
          </m.div>
        ) : proposal.status === 'confirmed' ? (
          <m.div
            key="confirmed"
            {...enterAnim}
            className="inline-flex items-center gap-1.5 rounded-xl border border-hairline bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--dr-success)]"
          >
            <Check strokeWidth={1.75} className="size-3.5 shrink-0" aria-hidden="true" />
            <span>{formatConfirmedText(actions)}</span>
          </m.div>
        ) : (
          <m.div
            key="cancelled"
            {...enterAnim}
            className="inline-flex items-center gap-1.5 px-1 text-xs text-[var(--text-muted)]"
          >
            <span>تم التخطي</span>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export const MemoryChips: React.FC<{
  memories: MemoryItem[];
  onDeleteMemory: (id: string) => void;
  onOpenLifeProfile: () => void;
}> = ({ memories, onDeleteMemory, onOpenLifeProfile }) => (
  <section aria-labelledby="assistant-memories-heading" className="space-y-3">
    <div className="flex items-center justify-between gap-2">
      <h3 id="assistant-memories-heading" className="text-sm font-semibold text-ink">
        فاكر عنك{' '}
        <span className="font-mono-tabular text-xs font-normal text-[var(--text-muted)]">
          (<bdi dir="ltr">{memories.length}</bdi>)
        </span>
      </h3>
      <GlassButton
        variant="ghost"
        size="sm"
        onClick={onOpenLifeProfile}
        className="text-xs text-[var(--dr-aqua)] whitespace-nowrap"
      >
        <SlidersHorizontal strokeWidth={1.75} className="size-3.5" aria-hidden="true" />
        <span>الإعدادات</span>
      </GlassButton>
    </div>

    {memories.length === 0 ? (
      <p className="rounded-xl border border-hairline bg-[var(--bg-surface)] px-3.5 py-3 text-xs leading-relaxed text-[var(--text-muted)]">
        لسه مفيش ذكريات محفوظة — قول للمساعد اللي عايزه يفتكره وهيعرض عليك تحفظه بضغطة واحدة.
      </p>
    ) : (
      <ul className="space-y-2">
        {memories.map((mem) => (
          <li
            key={mem.id}
            className="flex items-start justify-between gap-2 rounded-xl border border-hairline bg-[var(--bg-surface)] ps-3 pe-1 py-1.5"
          >
            <div className="min-w-0 flex-1 py-1.5 space-y-1">
              <span className="inline-block text-[11px] font-medium text-[var(--dr-aqua)]">
                {MEMORY_CATEGORY_LABELS[mem.category] ?? 'عام'}
              </span>
              <p className="text-xs leading-relaxed text-ink break-words">
                <bdi>{mem.ruleText}</bdi>
              </p>
            </div>
            <GlassButton
              variant="ghost"
              size="icon"
              onClick={() => onDeleteMemory(mem.id)}
              aria-label={`حذف «${mem.ruleText}»`}
              className="shrink-0 text-[var(--text-muted)] hover:text-rose-400"
            >
              <Trash2 strokeWidth={1.75} className="size-4" aria-hidden="true" />
            </GlassButton>
          </li>
        ))}
      </ul>
    )}

    <AssistantMemoryControls />
  </section>
);
