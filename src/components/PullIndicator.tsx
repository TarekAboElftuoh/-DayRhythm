import React from 'react';
import { RefreshCw } from 'lucide-react';
import { PULL_TRIGGER_PX } from '../utils/pullGesture';
import { useTr } from '../engines/i18nLive';

/** Small disc under the top bar while pulling or refreshing. */
export const PullIndicator: React.FC<{ pullPx: number; refreshing: boolean }> = ({ pullPx, refreshing }) => {
  const tr = useTr();
  if (!refreshing && pullPx <= 0) return null;
  const progress = refreshing ? 1 : pullPx / PULL_TRIGGER_PX;
  return (
    <div
      role="status"
      aria-label={refreshing ? tr('جارٍ التحديث', 'Refreshing') : tr('اسحب للتحديث', 'Pull to refresh')}
      className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+68px)] z-30 flex justify-center"
    >
      <span
        className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--dr-aqua)]/35 bg-[var(--bg-card)] text-[var(--dr-aqua)] shadow-lg"
        style={{ opacity: Math.min(1, progress) }}
      >
        <RefreshCw
          strokeWidth={1.75}
          className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`}
          style={refreshing ? undefined : { transform: `rotate(${progress * 270}deg)` }}
        />
      </span>
    </div>
  );
};
