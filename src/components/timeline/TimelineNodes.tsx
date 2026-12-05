import React, { useState } from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { MotionMaxScope } from '../ui/MotionMaxScope';
import { CheckCircle2, Circle, ExternalLink, Pencil, RotateCcw, Trash2 } from 'lucide-react';
import type { AppLanguage } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { reminderLabelAr } from '../../engines/rhythm/habitReminder';
import { haptic } from '../../services/hapticBridge';
import {
  formatDurationAr,
  type DayTimelinePlacedItem,
} from '../../engines/lifeRhythmEngine';
import { SPRING_SNAPPY, type TimelineRenderNode } from './types';
import { TimelineLockedNode } from './TimelineStaticNodes';
import { KIND_MARKS } from './kindMark';

const ROW_EXIT = { opacity: 0, scale: 0.97 };

const PlacedRow = React.memo<{
  item: DayTimelinePlacedItem;
  language: AppLanguage;
  isNow: boolean;
  onToggleMovable?: (item: DayTimelinePlacedItem) => void;
  onRestore?: (item: DayTimelinePlacedItem) => void;
  onDelete?: (item: DayTimelinePlacedItem) => void;
  onEdit?: (item: DayTimelinePlacedItem) => void;
}>(({ item, language, isNow, onToggleMovable, onRestore, onDelete, onEdit }) => {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const canDelete = !!onDelete && item.kind === 'event' && !!item.scheduleBlockId;
  const mark = KIND_MARKS[item.kind];
  return (
    <div className="relative flex items-stretch gap-3">
      <span
        aria-hidden="true"
        className={`relative z-10 mt-4 -me-[19px] sm:-me-[21px] h-2.5 w-2.5 rounded-full border shrink-0 transition-colors ${
          item.completed
            ? 'bg-[var(--dr-success)] border-[var(--dr-success)]'
            : isNow
              ? 'bg-[var(--dr-aqua)] border-[var(--dr-aqua)]'
              : 'bg-black border-[#7FFFD4]/45'
        }`}
      />

      <div
        className={`relative isolate flex-1 rounded-2xl border px-3 py-2.5 flex items-center justify-between gap-2 glass-card ${
          item.completed ? 'opacity-55' : ''
        }`}
      >
        <span aria-hidden="true" style={mark.barStyle} className={`pointer-events-none absolute inset-y-2 start-1 w-[3px] rounded-full ${mark.barClass}`} />
        {isNow && (
          // glides to the next row when "now" advances; no blur on scrolling rows
          <m.div layoutId="timeline-now-highlight" transition={SPRING_SNAPPY} className="absolute -inset-px -z-10 rounded-2xl glass-pill-active pointer-events-none" />
        )}
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
          {onToggleMovable && <button
            type="button"
            onClick={() => onToggleMovable(item)}
            aria-label={item.completed ? `إعادة فتح ${item.title}` : `إتمام ${item.title}`}
            className="min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] -ms-1 flex items-center justify-center rounded-xl text-zinc-400 hover:text-[var(--dr-aqua)] hover:bg-[#7FFFD4]/[0.06] cursor-pointer shrink-0 transition-colors"
          >
            {item.completed ? (
              <CheckCircle2 strokeWidth={1.75} className="w-5 h-5 text-[var(--dr-success)]" />
            ) : (
              <Circle strokeWidth={1.75} className="w-5 h-5" />
            )}
          </button>}

          <span className="text-lg leading-none shrink-0" aria-hidden="true">
            {item.emoji}
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span
                className={`text-sm font-semibold break-words ${
                  item.completed ? 'line-through text-zinc-500' : 'text-zinc-100'
                }`}
              >
                {item.title}
              </span>
              {isNow && (
                <span className="text-xs font-bold text-[var(--dr-success)]">· الآن</span>
              )}
            </div>
            <div className="font-mono-tabular text-xs text-zinc-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
              <mark.Icon strokeWidth={1.75} role="img" aria-label={mark.labelAr} className="h-3 w-3 shrink-0 text-zinc-500" />
              <span className="text-[#7FFFD4]/90">
                {item.habit?.reminderOnly ? reminderLabelAr(item.startMin) : `${formatMinutes12h(item.startMin, language)} – ${formatMinutes12h(item.endMin, language)}`}
              </span>
              {!item.habit?.reminderOnly && <span className="text-zinc-500">· {formatDurationAr(item.durationMin)}</span>}
            </div>
          </div>
        </div>

        {onRestore && confirmingDelete && (
          <div className="flex items-center gap-1.5 min-h-[40px] -me-1 shrink-0 whitespace-nowrap">
            <span className="text-xs text-zinc-300">حذف؟</span>
            <button
              type="button"
              onClick={() => { haptic('click'); setConfirmingDelete(false); onDelete?.(item); }}
              className="min-h-[44px] sm:min-h-[36px] px-2.5 rounded-xl border border-rose-400/45 bg-rose-400/15 text-xs font-bold text-rose-200 cursor-pointer"
            >
              تأكيد
            </button>
            <button
              type="button"
              onClick={() => { haptic('tick'); setConfirmingDelete(false); }}
              className="min-h-[44px] sm:min-h-[36px] px-2.5 rounded-xl border border-[var(--border-subtle)] text-xs text-zinc-300 cursor-pointer"
            >
              إلغاء
            </button>
          </div>
        )}
        {onRestore && !confirmingDelete && (
          <div className="flex items-center gap-1 -me-1 shrink-0">
            {canDelete && (
              <button
                type="button"
                onClick={() => { haptic('tick'); setConfirmingDelete(true); }}
                aria-label={`حذف ${item.title}`}
                title="حذف نهائي"
                className="min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] flex items-center justify-center rounded-xl text-zinc-400 hover:text-rose-300 hover:bg-rose-400/[0.08] cursor-pointer shrink-0 transition-colors"
              >
                <Trash2 strokeWidth={1.75} className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onRestore(item)}
              aria-label={`إعادة ${item.title} إلى جدول اليوم`}
              title="إعادة إلى جدول اليوم"
              className="min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] flex items-center justify-center rounded-xl text-zinc-400 hover:text-[var(--dr-aqua)] hover:bg-[#7FFFD4]/[0.06] cursor-pointer shrink-0 transition-colors"
            >
              <RotateCcw strokeWidth={1.75} className="w-4 h-4" />
            </button>
          </div>
        )}

        {onEdit && !confirmingDelete && (
          <button
            type="button"
            onClick={() => { haptic('tick'); onEdit(item); }}
            aria-label={`تعديل وقت ومدة ${item.title}`}
            title="تعديل الوقت والمدة"
            className="min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] -me-1 flex items-center justify-center rounded-xl text-zinc-400 hover:text-[var(--dr-aqua)] hover:bg-[#7FFFD4]/[0.06] cursor-pointer shrink-0 transition-colors"
          >
            <Pencil strokeWidth={1.75} className="w-4 h-4" />
          </button>
        )}

        {item.googleHtmlLink && (
          <a
            href={item.googleHtmlLink}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`فتح ${item.title} في Google Calendar`}
            className="min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] -me-1 flex items-center justify-center rounded-xl text-zinc-400 hover:text-[var(--dr-success)] hover:bg-[#7FFFD4]/[0.06] transition-colors shrink-0"
            title="فتح في Google Calendar"
          >
            <ExternalLink strokeWidth={1.75} className="w-4 h-4" />
          </a>
        )}
      </div>
    </div>
  );
});
PlacedRow.displayName = 'PlacedRow';

export const TimelineNodes: React.FC<{
  nodes: TimelineRenderNode[];
  language: AppLanguage;
  nowMinutes: number;
  onToggleMovable?: (item: DayTimelinePlacedItem) => void;
  onRestoreItem?: (item: DayTimelinePlacedItem) => void;
  onDeleteItem?: (item: DayTimelinePlacedItem) => void;
  onEditItem?: (item: DayTimelinePlacedItem) => void;
}> = React.memo(({ nodes, language, nowMinutes, onToggleMovable, onRestoreItem, onDeleteItem, onEditItem }) => (
  <MotionMaxScope>
    <div className="relative pe-4 sm:pe-5 space-y-2.5">
    <div
      aria-hidden="true"
      className="absolute right-[7px] sm:right-[9px] top-3 bottom-3 w-px bg-[var(--border-subtle)]"
    />

    <AnimatePresence initial={false}>
      {nodes.map((node) => {
        if (node.kind === 'ghost') return null;

        if (node.kind === 'locked') {
          return (
            <m.div key={node.data.id} layout exit={ROW_EXIT} transition={SPRING_SNAPPY}>
              <TimelineLockedNode
                blk={node.data}
                language={language}
                nowMinutes={nowMinutes}
              />
            </m.div>
          );
        }

        const item = node.data;
        const isNow = !item.completed && nowMinutes >= item.startMin && nowMinutes < item.endMin;
        return (
          <m.div key={item.id} layout exit={ROW_EXIT} transition={SPRING_SNAPPY}>
            <PlacedRow item={item} language={language} isNow={isNow} onToggleMovable={onToggleMovable} onRestore={onRestoreItem} onDelete={onDeleteItem} onEdit={onEditItem} />
          </m.div>
        );
      })}
    </AnimatePresence>
  </div>
  </MotionMaxScope>
));
