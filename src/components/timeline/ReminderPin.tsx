import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
import { useBackPressHandler } from '../../utils/useBackPressHandler';
import { floatingGlassSurface } from '../ui/sheetTokens';
import { usePopoverAnchor } from './usePopoverAnchor';
import type { AppLanguage } from '../../types/dayrhythm';
import type { DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { pinExtraLabel, type ReminderPinGroup } from '../../engines/rhythm/reminderPins';
import { FluentEmoji } from '../FluentEmoji';
import { ownEmoji } from './kindMark';
import type { DayYMapper } from './dayYMapper';
import { TimeText } from '../ui/TimeText';

const PIN_PX = 20;
/** Half of the 44px touch target around a pin. */
const TOUCH_HALF_PX = 22;

interface PinHandlers {
  onSelect?: (item: DayTimelinePlacedItem) => void;
  onMovePointerDown?: (e: React.PointerEvent<HTMLElement>, item: DayTimelinePlacedItem) => void;
  onPointerMove?: (e: React.PointerEvent<HTMLElement>) => void;
  onPointerEnd?: (e: React.PointerEvent<HTMLElement>) => void;
}

const ReminderPin: React.FC<PinHandlers & {
  group: ReminderPinGroup;
  topPx: number;
  nearCard: boolean;
  language: AppLanguage;
  draggingId?: string;
}> = ({ group, topPx, nearCard, language, draggingId, onSelect, onMovePointerDown, onPointerMove, onPointerEnd }) => {
  const [open, setOpen] = useState(false);
  const { anchorStyle, panelStyle } = usePopoverAnchor('block-end');
  const reduced = useReducedMotion();
  const pinRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useBackPressHandler(open, () => setOpen(false), 'sheet');
  useEffect(() => {
    if (!open) return undefined;
    const close = () => setOpen(false);
    const onPointerDown = (e: PointerEvent) => {
      if (e.target instanceof Node && (menuRef.current?.contains(e.target) || pinRef.current?.contains(e.target))) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      close();
      pinRef.current?.focus({ preventScroll: true });
    };
    // A pin scrolled out of view must not leave its menu floating.
    const seen = new IntersectionObserver(([entry]) => { if (entry && !entry.isIntersecting) close(); });
    if (pinRef.current) seen.observe(pinRef.current);
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKey);
    return () => {
      seen.disconnect();
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  const [item] = group.items;
  const merged = group.items.length > 1;
  const time = formatMinutes12h(group.startMin, language);
  const dragging = group.items.some((i) => i.id === draggingId);

  return (
    <div style={{ top: `${topPx}px` }} className={`pointer-events-none absolute inset-x-0 h-0 ${open ? 'z-40' : 'z-[36]'}`}>
      <div aria-hidden="true" className="absolute inset-x-0 -top-px h-px bg-[var(--dr-aqua)]/50" />
      {/* A tap opens the sheet, a 220ms hold drags the point. There is no resize strip. */}
      <button
        ref={pinRef}
        type="button"
        data-timeline-item-id={item.id}
        aria-label={`تذكير: ${group.items.map((i) => i.title).join('، ')} (${time})`}
        aria-expanded={merged ? open : undefined}
        onClick={() => (merged ? setOpen((v) => !v) : onSelect?.(item))}
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => onMovePointerDown?.(e, item)}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        style={{ ...anchorStyle, height: `${PIN_PX}px`, top: `-${PIN_PX / 2}px`, touchAction: dragging ? 'none' : 'pan-y' }}
        className={`dr-press pointer-events-auto absolute end-1 inline-flex min-w-11 ${nearCard ? 'max-w-[55%]' : 'max-w-[75%]'} select-none items-center gap-1 whitespace-nowrap rounded-full border border-hairline bg-[var(--dr-modal-surface)] px-2 dr-phone-micro text-[11px] leading-4 text-ink cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--dr-aqua)] ${
          dragging ? 'opacity-30' : ''
        } after:absolute after:inset-x-0 after:top-1/2 after:-translate-y-1/2 after:h-[44px] after:content-['']`}
      >
        {ownEmoji(item.emoji) && <FluentEmoji emoji={item.emoji} size={12} className="shrink-0" />}
        <bdi dir="auto" className={`min-w-0 truncate dr-phone-meta font-semibold ${item.completed ? 'line-through' : ''}`}>{item.title}</bdi>
        {merged && <span className="font-bold text-[var(--dr-aqua)]"><bdi dir="ltr">{pinExtraLabel(group.items.length)}</bdi></span>}
        <span className="shrink-0 dr-grid-time font-mono-tabular text-[var(--text-muted)]"><TimeText value={time} /></span>
      </button>
      {merged && typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
        {open && <m.div
          key="reminder-menu" ref={menuRef}
          initial={{ opacity: 0, y: reduced ? 0 : -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: reduced ? 0 : -4 }}
          transition={{ duration: 0.14, ease: 'easeOut' }}
          dir="rtl"
          role="group"
          aria-label="التذكيرات"
          style={panelStyle}
          onClick={(event) => event.stopPropagation()}
          className={`z-50 flex max-w-[calc(100vw-16px)] flex-col overflow-hidden rounded-xl border ${floatingGlassSurface}`}
        >
          {group.items.map((i) => (
            <button
              key={i.id} type="button" onClick={() => { setOpen(false); onSelect?.(i); }}
              className="dr-press min-h-11 min-w-11 px-3 text-start text-xs text-ink hover:bg-[var(--border-locked)] cursor-pointer"
            >
              <FluentEmoji emoji={i.emoji} size={13} className="align-[-2px] me-1" /><bdi>{i.title}</bdi>
            </button>
          ))}
        </m.div>}
        </AnimatePresence>,
        document.body,
      )}
    </div>
  );
};

/** Reminder-only habits on the grid: a line at the exact minute and a compact pill, in no column. */
export const ReminderPins: React.FC<PinHandlers & {
  groups: ReminderPinGroup[];
  /** Cards on the grid: leave room for adjacent card titles. */
  slices: ReadonlyArray<{ topPx: number; heightPx: number }>;
  yMap: DayYMapper;
  language: AppLanguage;
  draggingId?: string;
}> = ({ groups, slices, yMap, ...rest }) => (
  <>
    {groups.map((group) => {
      const topPx = yMap.minToY(group.startMin);
      const nearCard = slices.some((s) => s.topPx < topPx + TOUCH_HALF_PX && s.topPx + s.heightPx > topPx - TOUCH_HALF_PX);
      return <ReminderPin key={group.items[0].id} group={group} topPx={topPx} nearCard={nearCard} {...rest} />;
    })}
  </>
);
