import React, { useSyncExternalStore } from 'react';
import { AlertTriangle, Pin, SlidersHorizontal, Trash2 } from 'lucide-react';
import type { MemoryActionProposal, MemoryItem, PendingProposal } from '../../types/dayrhythm';
import { MEMORY_CATEGORY_LABELS } from '../../engines/lifeRhythmEngine';
import {
  getCloudMemoriesSnapshot, LEGACY_PREFIX, removeAiMemory, subscribeCloudMemories, togglePinAiMemory,
} from '../../ai/memoryStore';
import {
  detectSettingConflict, findNearDuplicate, type LiveSettingValues,
} from '../../ai/memory/memoryConflicts';
import { refuseMemorySuggestion } from '../../ai/memory/suggestions';
import { countProposalItems } from '../../services/geminiSanitizer/proposalPayload';
import { GlassButton } from '../ui/GlassButton';
import { AssistantMemoryControls } from './AssistantMemoryControls';
import { MemorySuggestionChip } from './MemorySuggestionChip';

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
  liveSettings?: LiveSettingValues;
}> = ({ msgId, proposal, isExecuting, onConfirm, onCancel, liveSettings }) => {
  const actions = proposal.memoryActions ?? [];
  if (actions.length === 0) return null;

  const isRemoveOnly = actions.every((a) => a.operation === 'remove');
  const firstAdd = actions.length === 1 && actions[0].operation === 'add' ? actions[0] : null;
  const duplicateMatch =
    proposal.status === 'pending' && firstAdd
      ? findNearDuplicate(firstAdd.ruleText, getCloudMemoriesSnapshot())
      : null;
  const settingConflict =
    proposal.status === 'pending' && firstAdd
      ? detectSettingConflict({ text: firstAdd.ruleText }, liveSettings)
      : null;

  const handleAccept = () => {
    if (duplicateMatch && firstAdd) {
      const targetId = duplicateMatch.existingId.replace(/^legacy_/, '');
      const replacedProposal: PendingProposal = {
        ...proposal,
        memoryActions: [{ ...firstAdd, operation: 'update', memoryId: targetId }],
      };
      onConfirm(msgId, replacedProposal);
      return;
    }
    onConfirm(msgId, proposal);
  };

  return (
    <MemorySuggestionChip
      prompts={actions.map(formatSuggestionPrompt)}
      status={proposal.status}
      isBusy={isExecuting}
      acceptLabel={isRemoveOnly ? 'تأكيد' : duplicateMatch ? 'استبدال' : 'حفظ'}
      confirmedText={formatConfirmedText(actions)}
      duplicateMatch={duplicateMatch}
      settingConflict={settingConflict}
      onAccept={handleAccept}
      onDismiss={() => {
        refuseMemorySuggestion(proposal);
        onCancel(msgId);
      }}
    />
  );
};

export const MemoryChips: React.FC<{
  memories: MemoryItem[];
  onDeleteMemory: (id: string) => void;
  onOpenLifeProfile: () => void;
  liveSettings?: LiveSettingValues;
}> = ({ memories, onDeleteMemory, onOpenLifeProfile, liveSettings }) => {
  const cloudRows = useSyncExternalStore(
    subscribeCloudMemories,
    getCloudMemoriesSnapshot,
    getCloudMemoriesSnapshot,
  );
  const pinnedByLegacyId = new Map(
    cloudRows
      .filter((row) => row.id.startsWith(LEGACY_PREFIX))
      .map((row) => [row.id.slice(LEGACY_PREFIX.length), Boolean(row.pinned)]),
  );
  const corrections = cloudRows.filter((row) => row.kind === 'correction');

  return (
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
          {memories.map((mem) => {
            const conflict = detectSettingConflict({ text: mem.ruleText }, liveSettings);
            const hasCloudRow = pinnedByLegacyId.has(mem.id);
            const isPinned = pinnedByLegacyId.get(mem.id) === true;
            return (
              <li
                key={mem.id}
                className="flex items-start justify-between gap-2 rounded-xl border border-hairline bg-[var(--bg-surface)] ps-3 pe-1 py-1.5"
              >
                <div className="min-w-0 flex-1 py-1.5 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-block text-[11px] font-medium text-[var(--dr-aqua)]">
                      {MEMORY_CATEGORY_LABELS[mem.category] ?? 'عام'}
                    </span>
                    {conflict && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--dr-warning)]">
                        <AlertTriangle strokeWidth={1.75} className="size-3 shrink-0" aria-hidden="true" />
                        <span>{conflict.labelAr}</span>
                      </span>
                    )}
                  </div>
                  <p className="text-xs leading-relaxed text-ink break-words">
                    <bdi>{mem.ruleText}</bdi>
                  </p>
                </div>
                <div className="flex shrink-0 items-center">
                  {hasCloudRow && (
                    <GlassButton
                      variant="ghost"
                      size="icon"
                      onClick={() => togglePinAiMemory(`${LEGACY_PREFIX}${mem.id}`)}
                      aria-pressed={isPinned}
                      aria-label={isPinned ? `إلغاء تثبيت «${mem.ruleText}»` : `تثبيت «${mem.ruleText}»`}
                      className={isPinned ? 'shrink-0 text-[var(--dr-aqua)]' : 'shrink-0 text-[var(--text-muted)]'}
                    >
                      <Pin strokeWidth={1.75} className="size-4" aria-hidden="true" />
                    </GlassButton>
                  )}
                  <GlassButton
                    variant="ghost"
                    size="icon"
                    onClick={() => onDeleteMemory(mem.id)}
                    aria-label={`حذف «${mem.ruleText}»`}
                    className="shrink-0 text-[var(--text-muted)] hover:text-rose-400"
                  >
                    <Trash2 strokeWidth={1.75} className="size-4" aria-hidden="true" />
                  </GlassButton>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {corrections.length > 0 && (
        <section className="space-y-1.5 pt-2 border-t border-hairline text-xs">
          <h4 className="font-semibold text-ink">اقتراحات مرفوضة</h4>
          <ul className="space-y-1.5">
            {corrections.map((row) => (
              <li
                key={row.id}
                className="flex min-w-0 items-center justify-between gap-2 rounded-xl border border-hairline bg-[var(--bg-surface)] ps-3 pe-1 py-1"
              >
                <bdi className="truncate text-ink">{row.text}</bdi>
                <GlassButton
                  variant="ghost"
                  size="icon"
                  onClick={() => removeAiMemory(row.id)}
                  aria-label={`حذف «${row.text}»`}
                  className="shrink-0 text-[var(--text-muted)] hover:text-rose-400"
                >
                  <Trash2 strokeWidth={1.75} className="size-4" aria-hidden="true" />
                </GlassButton>
              </li>
            ))}
          </ul>
        </section>
      )}

      <AssistantMemoryControls />
    </section>
  );
};
