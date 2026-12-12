import React, { useState } from 'react';
import { glassSurface } from '../ui/sheetTokens';
import { AnimatePresence, m } from 'framer-motion';
import { GlassButton } from '../ui/GlassButton';
import { FluentEmoji } from '../FluentEmoji';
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
              : 'bg-black border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)]'
        }`}
      />

      <div
        className={`relative isolate min-w-0 flex-1 rounded-2xl border px-3 py-2.5 flex items-center justify-between gap-2 ${onRestore ? 'max-sm:flex-wrap' : ''} ${glassSurface} ${
          item.completed ? 'opacity-55' : ''
        }`}
      >
        <span aria-hidden="true" style={mark.barStyle} className={`pointer-events-none absolute inset-y-2 start-1 w-[3px] rounded-full ${mark.barClass}`} />
        {isNow && (
          // glides to the next row when "now" advances; no blur on scrolling rows
          <m.div layoutId="timeline-now-highlight" transition={SPRING_SNAPPY} className="absolute -inset-px -z-10 rounded-2xl glass-pill-active pointer-events-none" />
        )}
        <div className={`flex items-center gap-1.5 sm:gap-2 min-w-0 ${onRestore ? 'max-sm:basis-full sm:flex-1' : 'flex-1'}`}>
          {onToggleMovable && <GlassButton
            variant="ghost"
            size="icon"
            onClick={() => onToggleMovable(item)}
            aria-label={item.completed ? `إعادة فتح ${item.title}` : `إتمام ${item.title}`}
            className="-ms-1 shrink-0 sm:min-h-[40px]! sm:min-w-[40px]!"
          >
            {item.completed ? (
              <CheckCircle2 strokeWidth={1.75} className="w-5 h-5 text-[var(--dr-success)]" />
            ) : (
              <Circle strokeWidth={1.75} className="w-5 h-5" />
            )}
          </GlassButton>}

          <FluentEmoji emoji={item.emoji} size={18} className="shrink-0" />

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span
                className={`text-sm font-semibold break-words ${
                  item.completed ? 'line-through text-[var(--text-muted)]' : 'text-[var(--text-primary)]'
                }`}
              >
                {item.title}
              </span>
              {isNow && (
                <span className="text-xs font-bold text-[var(--dr-success)]">· الآن</span>
              )}
            </div>
            <div className="font-mono-tabular text-xs text-[var(--text-muted)] mt-0.5 flex items-center gap-1.5 flex-wrap">
              <mark.Icon strokeWidth={1.75} role="img" aria-label={mark.labelAr} className="h-3 w-3 shrink-0 text-[var(--text-muted)]" />
              <span className="text-[var(--dr-aqua)]/90">
                {item.habit?.reminderOnly ? <bdi>{reminderLabelAr(item.startMin)}</bdi> : (
                  <><bdi>{formatMinutes12h(item.startMin, language)}</bdi> – <bdi>{formatMinutes12h(item.endMin, language)}</bdi></>
                )}
              </span>
              {!item.habit?.reminderOnly && <span className="text-[var(--text-muted)]">· {formatDurationAr(item.durationMin)}</span>}
            </div>
          </div>
        </div>

        {onRestore && confirmingDelete && (
          <div className="flex items-center gap-1.5 max-sm:ms-auto min-h-[40px] -me-1 shrink-0 whitespace-nowrap">
            <span className="text-xs text-[var(--text-primary)]">حذف؟</span>
            <GlassButton
              variant="danger"
              size="sm"
              onClick={() => { haptic('click'); setConfirmingDelete(false); onDelete?.(item); }}
              className="sm:min-h-[36px] font-bold"
            >
              تأكيد
            </GlassButton>
            <GlassButton
              size="sm"
              onClick={() => { haptic('tick'); setConfirmingDelete(false); }}
              className="sm:min-h-[36px]"
            >
              إلغاء
            </GlassButton>
          </div>
        )}
        {onRestore && !confirmingDelete && (
          <div className="flex items-center gap-1 max-sm:ms-auto -me-1 shrink-0">
            {canDelete && (
              <GlassButton
                variant="danger"
                size="icon"
                onClick={() => { haptic('tick'); setConfirmingDelete(true); }}
                aria-label={`حذف ${item.title}`}
                title="حذف نهائي"
                className="shrink-0 sm:min-h-[40px]! sm:min-w-[40px]!"
              >
                <Trash2 strokeWidth={1.75} className="w-4 h-4" />
              </GlassButton>
            )}
            <GlassButton
              variant="ghost"
              size="icon"
              onClick={() => onRestore(item)}
              aria-label={`إعادة ${item.title} إلى جدول اليوم`}
              title="إعادة إلى جدول اليوم"
              className="shrink-0 sm:min-h-[40px]! sm:min-w-[40px]!"
            >
              <RotateCcw strokeWidth={1.75} className="w-4 h-4" />
            </GlassButton>
          </div>
        )}

        {onEdit && !confirmingDelete && (
          <GlassButton
            variant="ghost"
            size="icon"
            onClick={() => { haptic('tick'); onEdit(item); }}
            aria-label={`تعديل وقت ومدة ${item.title}`}
            title="تعديل الوقت والمدة"
            className="-me-1 shrink-0 sm:min-h-[40px]! sm:min-w-[40px]!"
          >
            <Pencil strokeWidth={1.75} className="w-4 h-4" />
          </GlassButton>
        )}

        {item.googleHtmlLink && (
          <a
            href={item.googleHtmlLink}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`فتح ${item.title} في Google Calendar`}
            className="min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] -me-1 flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--dr-success)] hover:bg-[var(--dr-aqua)]/[0.06] [html.theme-sun_&]:hover:bg-[var(--sun-hover)] transition-colors shrink-0"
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
