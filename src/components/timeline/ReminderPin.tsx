import React, { useState } from 'react';
import type { AppLanguage } from '../../types/dayrhythm';
import type { DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { pinExtraLabel, type ReminderPinGroup } from '../../engines/rhythm/reminderPins';
import { FluentEmoji } from '../FluentEmoji';
import type { DayYMapper } from './dayYMapper';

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
  roomy: boolean;
  language: AppLanguage;
  draggingId?: string;
}> = ({ group, topPx, roomy, language, draggingId, onSelect, onMovePointerDown, onPointerMove, onPointerEnd }) => {
  const [open, setOpen] = useState(false);
  const [item] = group.items;
  const merged = group.items.length > 1;
  const time = formatMinutes12h(group.startMin, language);
  const dragging = group.items.some((i) => i.id === draggingId);

  return (
    <div style={{ top: `${topPx}px` }} className={`pointer-events-none absolute inset-x-0 h-0 ${open ? 'z-40' : 'z-[36]'}`}>
      <div aria-hidden="true" className="absolute inset-x-0 -top-px h-px bg-[var(--dr-aqua)]/50" />
      {/* A tap opens the sheet, a 220ms hold drags the point. There is no resize strip. */}
      <button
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
        style={{ height: `${PIN_PX}px`, top: `-${PIN_PX / 2}px`, touchAction: dragging ? 'none' : 'pan-y' }}
        className={`pointer-events-auto absolute end-1 inline-flex max-w-[75%] select-none items-center gap-1 whitespace-nowrap rounded-full border border-[var(--dr-aqua)]/50 bg-[#18181B] px-2 text-[11px] leading-none text-zinc-100 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--dr-aqua)] ${
          dragging ? 'opacity-30' : item.completed ? 'opacity-55' : ''
        } ${roomy ? "after:absolute after:inset-x-0 after:-inset-y-3 after:content-['']" : ''}`}
      >
        <FluentEmoji emoji={item.emoji} size={12} className="shrink-0" />
        <span className={`truncate font-semibold ${item.completed ? 'line-through' : ''}`}>{item.title}</span>
        {merged && <span className="font-bold text-[var(--dr-aqua)]">{pinExtraLabel(group.items.length)}</span>}
        <span className="font-mono-tabular text-[var(--dr-aqua)]">{time}</span>
      </button>
      {merged && open && (
        <div className="pointer-events-auto absolute end-1 top-3 flex flex-col overflow-hidden rounded-xl border border-[var(--dr-aqua)]/40 bg-[#18181B]">
          {group.items.map((i) => (
            <button
              key={i.id} type="button" onClick={() => { setOpen(false); onSelect?.(i); }}
              className="min-h-[44px] px-3 text-right text-xs text-zinc-100 hover:bg-white/10 cursor-pointer"
            >
              <FluentEmoji emoji={i.emoji} size={13} className="align-[-2px] me-1" />{i.title}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

/** Reminder-only habits on the grid: a line at the exact minute and a compact pill, in no column. */
export const ReminderPins: React.FC<PinHandlers & {
  groups: ReminderPinGroup[];
  /** Cards on the grid: the larger touch target is used only where none of them is near. */
  slices: ReadonlyArray<{ topPx: number; heightPx: number }>;
  yMap: DayYMapper;
  language: AppLanguage;
  draggingId?: string;
}> = ({ groups, slices, yMap, ...rest }) => (
  <>
    {groups.map((group) => {
      const topPx = yMap.minToY(group.startMin);
      const roomy = !slices.some((s) => s.topPx < topPx + TOUCH_HALF_PX && s.topPx + s.heightPx > topPx - TOUCH_HALF_PX);
      return <ReminderPin key={group.items[0].id} group={group} topPx={topPx} roomy={roomy} {...rest} />;
    })}
  </>
);
