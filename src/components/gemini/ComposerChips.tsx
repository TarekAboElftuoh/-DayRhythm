import React from 'react';
import { MapPin, Search } from 'lucide-react';
import type { AiProviderMode } from '../../ai/providerMode';
import { FluentEmoji } from '../FluentEmoji';
import { GlassButton } from '../ui/GlassButton';
import { LOCAL_ACTION_CHIPS, QUICK_ACTION_CHIPS, SUGGESTED_PROMPTS, type LaneOverride } from './types';

const LANES = [
  { id: 'search', label: 'بحث', Icon: Search },
  { id: 'maps', label: 'أماكن', Icon: MapPin },
] as const;

/** Suggestions, led by two optional toggles that pin the next message to Search or Maps. */
export const ComposerChips: React.FC<{
  engine: AiProviderMode;
  lane: LaneOverride | null;
  onLaneChange: (lane: LaneOverride | null) => void;
  loading: boolean;
  onSend: (prompt: string) => void;
}> = ({ engine, lane, onLaneChange, loading, onSend }) => {
  const chips = engine === 'local' ? LOCAL_ACTION_CHIPS : QUICK_ACTION_CHIPS;
  return (
    <div className="px-3 sm:px-4 py-2 border-t border-hairline flex shrink-0 items-center gap-2 overflow-x-auto snap-x scroll-px-3 bg-[var(--bg-surface)] no-scrollbar">
      {engine !== 'local' && LANES.map(({ id, label, Icon }) => (
        <GlassButton
          key={id}
          variant={lane === id ? 'pill-active' : 'pill'}
          size="sm"
          disabled={loading}
          aria-pressed={lane === id}
          onClick={() => onLaneChange(lane === id ? null : id)}
          className="snap-start whitespace-nowrap shrink-0"
        >
          <Icon strokeWidth={1.75} className="h-4 w-4 shrink-0 text-[var(--dr-aqua)]" aria-hidden="true" />
          <span>{label}</span>
        </GlassButton>
      ))}
      {lane
        ? SUGGESTED_PROMPTS[lane].map((prompt) => (
            <GlassButton key={prompt} variant="pill" size="sm" disabled={loading} onClick={() => onSend(prompt)} className="snap-start whitespace-nowrap shrink-0">
              {prompt}
            </GlassButton>
          ))
        : chips.map((chip) => (
            <GlassButton key={chip.label} variant="pill" size="sm" disabled={loading} onClick={() => onSend(chip.prompt)} className="snap-start whitespace-nowrap shrink-0">
              <FluentEmoji emoji={chip.emoji} size={14} className="shrink-0" />
              <span>{chip.label}</span>
            </GlassButton>
          ))}
    </div>
  );
};
