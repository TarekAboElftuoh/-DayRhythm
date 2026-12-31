import React from 'react';
import { Bell } from 'lucide-react';
import { formatDurationAr } from '../../engines/rhythm/constants';
import { FluentEmoji } from '../FluentEmoji';
import { ownEmoji } from './kindMark';
import type { ExternalGridDrag } from './useUnplacedTrayLayer';

/** Pill that follows the pointer while a tray row is dragged onto the grid. */
export const UnplacedDragGhost: React.FC<{ drag: ExternalGridDrag | null }> = ({ drag }) => {
  if (!drag) return null;
  const { item } = drag;
  return (
    <div style={{ left: `${drag.clientX}px`, top: `${drag.clientY - 28}px` }} className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2 inline-flex items-center gap-1.5 glass-pill rounded-full px-3 py-1.5 dr-phone-body text-xs font-bold text-[var(--dr-aqua)]">
      {ownEmoji(item.emoji) && <FluentEmoji emoji={item.emoji} size={14} className="shrink-0" />}
      <bdi dir="auto" className="max-w-[160px] truncate text-[var(--text-primary)]">{item.title}</bdi>
      <span className="font-mono-tabular text-[var(--dr-aqua)] inline-flex items-center">{item.habit?.reminderOnly ? <Bell size={16} strokeWidth={1.5} aria-hidden="true" /> : item.durationMin <= 0 ? 'تذكير' : formatDurationAr(item.durationMin)}</span>
    </div>
  );
};
