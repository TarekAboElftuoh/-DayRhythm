import React from 'react';
import type { AiPackStatus } from '../../../ai/native/aiBridgeTypes';
import { calcProgressPct, ERROR_LABELS, HOST_COPY, STATE_LABELS } from './packCopy';

export interface AiPackProgressProps {
  status: AiPackStatus;
  comingSoon?: boolean;
}

/** Fixed-height status and progress indicator announced politely to screen readers. */
export const AiPackProgress: React.FC<AiPackProgressProps> = ({ status, comingSoon }) => {
  if (comingSoon) {
    return (
      <div className="min-h-6 flex items-center" aria-live="polite">
        <span className="inline-flex items-center rounded-lg border border-hairline bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-muted)]">
          {HOST_COPY.comingSoon}
        </span>
      </div>
    );
  }

  const pct = calcProgressPct(status);
  const showBar =
    status.state === 'queued' ||
    status.state === 'downloading' ||
    status.state === 'paused' ||
    status.state === 'verifying';

  if (showBar) {
    return (
      <div className="min-h-6 flex items-center gap-2" aria-live="polite">
        <span className="text-[11px] text-[var(--text-muted)] whitespace-nowrap">
          {status.state === 'verifying' ? (
            STATE_LABELS.verifying
          ) : (
            <>
              {STATE_LABELS[status.state]}{' '}
              <bdi dir="ltr" className="font-mono text-ink">
                {pct}%
              </bdi>
            </>
          )}
        </span>
        <div
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          className="h-1.5 w-24 overflow-hidden rounded-full bg-[var(--bg-surface)] border border-hairline"
        >
          <div
            className="h-full rounded-full bg-[var(--dr-aqua)] transition-[width] duration-200"
            style={{ width: `${status.state === 'verifying' ? 100 : pct}%` }}
          />
        </div>
      </div>
    );
  }

  if (status.state === 'ready') {
    return (
      <div className="min-h-6 flex items-center" aria-live="polite">
        <span className="text-xs font-semibold text-emerald-400">{STATE_LABELS.ready}</span>
      </div>
    );
  }

  if (status.state === 'corrupt' || status.state === 'error') {
    const reason = status.errorCode ? ERROR_LABELS[status.errorCode] : STATE_LABELS[status.state];
    return (
      <div className="min-h-6 flex items-center" aria-live="polite">
        <span className="text-xs font-medium text-rose-400">{reason}</span>
      </div>
    );
  }

  return (
    <div className="min-h-6 flex items-center" aria-live="polite">
      <span className="text-xs text-[var(--text-muted)]">{STATE_LABELS.absent}</span>
    </div>
  );
};
