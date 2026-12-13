import React from 'react';
import { Timer } from 'lucide-react';
import { formatMinutes12h } from '../../engines/prayerEngine';
import type { FocusBlockKind, FocusBlockOption } from '../../engines/focus/focusBlocks';
import type { FocusOutcome } from '../../types/dayrhythm';
import { EmojiText } from '../EmojiText';
import { EmptyState } from '../ui/EmptyState';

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

  // Nothing to link: one state, the start button already runs a free session.
  if (blocks.length === 0) return <EmptyState icon={Timer} title="لا كتل مناسبة اليوم، الجلسة حرة" />;

  return (
    <div className="mb-4 rounded-2xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] p-2.5">
      <div className="mb-2 flex items-center justify-between gap-2 px-1">
        <span className="text-xs font-semibold text-[var(--text-primary)]">ربط التركيز بكتل اليوم</span>
        <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
          <bdi dir="ltr">{blocks.length}</bdi> كتل اليوم
        </span>
      </div>

      <div className="max-h-40 space-y-1.5 overflow-y-auto pe-0.5">
        <button
          type="button"
          disabled={locked}
          onClick={() => onSelectBlock(null)}
          className={`flex min-h-[44px] w-full items-center justify-between rounded-xl border px-3 py-2 text-start text-xs font-medium transition-colors duration-150 ${
            isFree
              ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)]'
              : 'border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          } ${locked ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
        >
          <span>تركيز حر (غير مرتبط بكتلة)</span>
          <span className="font-mono-tabular text-[11px] opacity-75"><bdi dir="ltr">25 / 50</bdi> د</span>
        </button>

        {blocks.map((block) => {
          const selected = selectedBlockId === block.blockId;
          const timeLabel = formatMinutes12h(block.startMin, 'ar');
          return (
            <div
              key={block.blockId}
              className={`flex items-center gap-1.5 rounded-xl border px-2 py-1 transition-colors duration-150 ${
                selected
                  ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15'
                  : 'border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-transparent'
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
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                  <span className="truncate">
                    <EmojiText text={`${block.emoji} ${block.title}`} size={13} />
                  </span>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[var(--text-muted)]">
                  <span className="font-mono-tabular"><bdi>{timeLabel}</bdi></span>
                  <span className="font-mono-tabular"><bdi dir="ltr">{block.durationMin}</bdi> د</span>
                  <span>{KIND_LABEL_AR[block.kind]}</span>
                  {block.result && (
                    <span className="font-mono-tabular text-[var(--dr-aqua)]">
                      فعلي <bdi dir="ltr">{block.result.actualMinutes}</bdi> د · {OUTCOME_LABEL_AR[block.result.outcome]}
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
                    : 'border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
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
