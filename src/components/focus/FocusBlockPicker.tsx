import React from 'react';
import { Timer } from 'lucide-react';
import { formatMinutes12h } from '../../engines/prayerEngine';
import type { FocusBlockKind, FocusBlockOption } from '../../engines/focus/focusBlocks';
import type { FocusOutcome } from '../../types/dayrhythm';
import { arCount } from '../../utils/arCount';
import { formatDurationAr } from '../../engines/rhythm/constants';
import { ownEmoji } from '../timeline/kindMark';
import { CHOICE_OFF, CHOICE_ON } from '../ui/choiceStyles';
import { TruncatedTitle } from '../ui/TruncatedTitle';
import { FluentEmoji } from '../FluentEmoji';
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
    <div className="mb-3 rounded-2xl border border-hairline bg-well p-2">
      <div className="mb-2 flex items-center justify-between gap-2 px-1">
        <span className="text-[13px] font-bold text-ink">ربط التركيز بكتل اليوم</span>
        <span className="font-mono-tabular text-[13px] text-[var(--dr-ink-soft)]">
          {arCount(blocks.length, BLOCKS_AR)}
        </span>
      </div>

      <div className="max-h-[176px] space-y-1.5 overflow-y-auto pe-0.5">
        <button
          type="button"
          disabled={locked}
          aria-pressed={isFree}
          onClick={() => onSelectBlock(null)}
          className={`dr-press flex min-h-[44px] w-full items-center justify-between rounded-xl border px-3 py-2 text-start text-[13px] ${
            isFree
              ? CHOICE_ON
              : CHOICE_OFF
          } ${locked ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
        >
          <span>تركيز حر (غير مرتبط بكتلة)</span>
          <span className="font-mono-tabular text-xs"><bdi dir="ltr">25 / 50</bdi> د</span>
        </button>

        {blocks.map((block) => {
          const selected = selectedBlockId === block.blockId;
          const timeLabel = formatMinutes12h(block.startMin, 'ar');
          return (
            <div
              key={block.blockId}
              className={`flex items-center gap-1.5 rounded-xl border py-1 pe-1 ps-3 transition-colors duration-150 ${
                selected ? 'dr-chosen' : 'border-hairline bg-ink/3'
              }`}
            >
              <button
                type="button"
                disabled={locked}
                aria-pressed={selected}
                onClick={() => onSelectBlock(block.blockId)}
                className={`flex min-h-[44px] min-w-0 flex-1 items-center gap-2.5 text-start ${
                  locked ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'
                }`}
              >
                {ownEmoji(block.emoji) && <FluentEmoji emoji={block.emoji!} size={20} className="shrink-0" />}
                <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                  <TruncatedTitle>
                    <EmojiText text={block.title} size={13} />
                  </TruncatedTitle>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-[var(--dr-ink-soft)]">
                  <span className="font-mono-tabular"><TimeText value={timeLabel} /></span>
                  <span aria-hidden="true">·</span>
                  <bdi dir="rtl" className="font-mono-tabular">{formatDurationAr(block.durationMin)}</bdi>
                  <span aria-hidden="true">·</span>
                  <span>{KIND_LABEL_AR[block.kind]}</span>
                  {block.result && (
                    <span className="font-mono-tabular text-[var(--dr-aqua)]">
                      فعلي <bdi dir="ltr">{block.result.actualMinutes}</bdi> د · {OUTCOME_LABEL_AR[block.result.outcome]}
                    </span>
                  )}
                </div>
                </div>
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={block.autoStart}
                aria-label={`بدء تلقائي لـ ${block.title}`}
                onClick={() => onToggleAutoStart(block.blockId)}
                className={`dr-press min-h-[44px] shrink-0 rounded-xl border px-2.5 text-xs cursor-pointer ${
                  block.autoStart ? CHOICE_ON : CHOICE_OFF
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
