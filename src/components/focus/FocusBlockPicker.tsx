import React from 'react';
import { Timer } from 'lucide-react';
import { formatMinutes12h } from '../../engines/prayerEngine';
import type { FocusBlockKind, FocusBlockOption } from '../../engines/focus/focusBlocks';
import type { FocusOutcome } from '../../types/dayrhythm';
import { arCount } from '../../utils/arCount';
import { formatDurationAr } from '../../engines/rhythm/constants';
import { ownEmoji } from '../timeline/kindMark';
import { TruncatedTitle } from '../ui/TruncatedTitle';
import { EmojiText } from '../EmojiText';
import { EmptyState } from '../ui/EmptyState';
import { TimeText } from '../ui/TimeText';

const BLOCKS_AR = { one: 'كتلة واحدة', two: 'كتلتان', few: 'كتل', many: 'كتلة' };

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
    <div className="mb-4 rounded-2xl border border-hairline bg-[var(--bg-surface)] p-2.5">
      <div className="mb-2 flex items-center justify-between gap-2 px-1">
        <span className="dr-phone-meta text-xs font-semibold text-ink">ربط التركيز بكتل اليوم</span>
        <span className="font-mono-tabular dr-phone-meta text-[11px] text-[var(--text-muted)]">
          {arCount(blocks.length, BLOCKS_AR)}
        </span>
      </div>

      <div className="max-h-40 space-y-1.5 overflow-y-auto pe-0.5">
        <button
          type="button"
          disabled={locked}
          onClick={() => onSelectBlock(null)}
          className={`dr-press flex min-h-[44px] w-full items-center justify-between rounded-xl border px-3 py-2 text-start dr-phone-meta text-xs font-medium ${
            isFree
              ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)]'
              : 'border-hairline bg-transparent text-[var(--text-muted)] hover:text-ink'
          } ${locked ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
        >
          <span>تركيز حر (غير مرتبط بكتلة)</span>
          <span className="font-mono-tabular dr-phone-meta text-[11px] opacity-75 sun:opacity-100"><bdi dir="ltr">25 / 50</bdi> د</span>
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
                  : 'border-hairline bg-transparent'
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
                <div className="flex items-center gap-1.5 dr-phone-body text-xs font-semibold text-ink">
                  <TruncatedTitle>
                    <EmojiText text={[ownEmoji(block.emoji), block.title].filter(Boolean).join(' ')} size={13} />
                  </TruncatedTitle>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 dr-phone-meta text-[11px] text-[var(--text-muted)]">
                  <span className="font-mono-tabular"><TimeText value={timeLabel} /></span>
                  <bdi dir="rtl" className="font-mono-tabular">{formatDurationAr(block.durationMin)}</bdi>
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
                className={`dr-press min-h-[44px] shrink-0 rounded-lg border px-2 dr-phone-meta text-[11px] font-medium cursor-pointer ${
                  block.autoStart
                    ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)]'
                    : 'border-hairline bg-transparent text-[var(--text-muted)] hover:text-ink'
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
