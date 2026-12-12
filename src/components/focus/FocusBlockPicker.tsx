import React from 'react';
import { formatMinutes12h } from '../../engines/prayerEngine';
import type { FocusBlockKind, FocusBlockOption } from '../../engines/focus/focusBlocks';
import type { FocusOutcome } from '../../types/dayrhythm';
import { EmojiText } from '../EmojiText';

const KIND_LABEL_AR: Record<FocusBlockKind, string> = {
  task: 'مهمة',
  event: 'موعد',
  habit: 'عادة',
};

const OUTCOME_LABEL_AR: Record<FocusOutcome, string> = {
  completed: 'مكتمل',
  partial: 'جزئي',
  abandoned: 'لم يكتمل',
};

interface FocusBlockPickerProps {
  blocks: readonly FocusBlockOption[];
  selectedBlockId: string | null;
  locked: boolean;
  onSelectBlock: (blockId: string | null) => void;
  onToggleAutoStart: (blockId: string) => void;
}

export const FocusBlockPicker: React.FC<FocusBlockPickerProps> = ({
  blocks,
  selectedBlockId,
  locked,
  onSelectBlock,
  onToggleAutoStart,
}) => {
  const isFree = selectedBlockId === null;

  return (
    <div className="mb-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
      <div className="mb-2 flex items-center justify-between gap-2 px-1">
        <span className="text-xs font-semibold text-zinc-200">ربط التركيز بكتل اليوم</span>
        <span className="font-mono-tabular text-[11px] text-zinc-400">
          {blocks.length > 0 ? `${blocks.length} كتل اليوم` : 'تركيز حر'}
        </span>
      </div>

      <div className="max-h-40 space-y-1.5 overflow-y-auto pe-0.5">
        <button
          type="button"
          disabled={locked}
          onClick={() => onSelectBlock(null)}
          className={`flex min-h-[44px] w-full items-center justify-between rounded-xl border px-3 py-2 text-start text-xs font-medium transition-colors duration-150 ${
            isFree
              ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/10 text-[var(--dr-aqua)]'
              : 'border-[var(--border-subtle)] bg-transparent text-zinc-300 hover:border-white/20'
          } ${locked ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
        >
          <span>تركيز حر (غير مرتبط بكتلة)</span>
          <span className="font-mono-tabular text-[11px] opacity-75">25 / 50 د</span>
        </button>

        {blocks.length === 0 && (
          <p className="px-2 py-1 text-[11px] text-zinc-400">لا توجد كتل 40 د أو أكثر اليوم</p>
        )}

        {blocks.map((block) => {
          const selected = selectedBlockId === block.blockId;
          const timeLabel = formatMinutes12h(block.startMin, 'ar');
          return (
            <div
              key={block.blockId}
              className={`flex items-center gap-1.5 rounded-xl border px-2 py-1 transition-colors duration-150 ${
                selected
                  ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/10'
                  : 'border-[var(--border-subtle)] bg-transparent'
              }`}
            >
              <button
                type="button"
                disabled={locked}
                onClick={() => onSelectBlock(block.blockId)}
                className={`min-h-[44px] min-w-0 flex-1 text-start ${
                  locked ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
                  <span className="truncate">
                    <EmojiText text={`${block.emoji} ${block.title}`} size={13} />
                  </span>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-zinc-400">
                  <span className="font-mono-tabular">{timeLabel}</span>
                  <span className="font-mono-tabular">{block.durationMin} د</span>
                  <span>{KIND_LABEL_AR[block.kind]}</span>
                  {block.result && (
                    <span className="font-mono-tabular text-[var(--dr-aqua)]">
                      فعلي {block.result.actualMinutes} د · {OUTCOME_LABEL_AR[block.result.outcome]}
                    </span>
                  )}
                </div>
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={block.autoStart}
                aria-label={`بدء تلقائي لـ ${block.title}`}
                onClick={() => onToggleAutoStart(block.blockId)}
                className={`min-h-[44px] shrink-0 rounded-lg border px-2 text-[11px] font-medium transition-colors duration-150 cursor-pointer ${
                  block.autoStart
                    ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)]'
                    : 'border-[var(--border-subtle)] bg-transparent text-zinc-400 hover:text-zinc-200'
                }`}
              >
                بدء تلقائي
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
