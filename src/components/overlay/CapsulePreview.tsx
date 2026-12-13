import React from 'react';
import type { CapsuleOrientation, CapsuleSize } from '../../types/dayrhythm';
import '../../styles/widget-glass-shimmer.css';

interface CapsulePreviewProps {
  orientation: CapsuleOrientation;
  size: CapsuleSize;
  shimmerEnabled: boolean;
}

const SIZE_LABELS: Record<CapsuleSize, string> = {
  sm: 'صغير',
  md: 'متوسط',
  lg: 'كبير',
};

const SIZE_SHELL: Record<CapsuleSize, { h: string; v: string; title: string; clock: string }> = {
  sm: { h: 'px-3 py-2 gap-2', v: 'px-3 py-2 w-[112px]', title: 'text-xs', clock: 'text-xs' },
  md: { h: 'px-4 py-2 gap-3', v: 'px-3 py-3 w-[132px]', title: 'text-xs', clock: 'text-sm' },
  lg: { h: 'px-5 py-3 gap-4', v: 'px-4 py-3 w-[152px]', title: 'text-sm', clock: 'text-base' },
};

/** Compact live geometry preview of `dr-capsule-surface` reflecting orientation, size, and shimmer. */
export const CapsulePreview: React.FC<CapsulePreviewProps> = ({
  orientation,
  size,
  shimmerEnabled,
}) => {
  const isVertical = orientation === 'vertical';
  const tokens = SIZE_SHELL[size] ?? SIZE_SHELL.md;
  const shimmerCls = shimmerEnabled ? 'dr-widget-shimmer' : '';
  const specLabel = `${isVertical ? 'رأسي' : 'أفقي'} · ${SIZE_LABELS[size] ?? SIZE_LABELS.md}`;

  return (
    <div
      aria-label={`معاينة الكبسولة (${specLabel})`}
      className="flex min-h-[96px] w-full items-center justify-center rounded-xl border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] px-3 py-3"
    >
      <div
        dir="rtl"
        className={`dr-capsule-surface ${shimmerCls} rounded-2xl ${
          isVertical
            ? `flex flex-col items-center text-center gap-1 ${tokens.v}`
            : `inline-flex items-center ${tokens.h}`
        }`}
      >
        <span className="inline-flex h-2 w-2 shrink-0 rounded-full bg-[var(--dr-aqua)]" aria-hidden="true" />
        <div className={isVertical ? 'space-y-1' : 'min-w-0'}>
          <div className={`font-semibold leading-snug text-[var(--text-primary)] ${tokens.title}`}>
            معاينة الكبسولة
          </div>
          <div className="text-xs text-[var(--text-muted)]">{specLabel}</div>
        </div>
        <bdi
          dir="ltr"
          className={`font-mono-tabular font-semibold text-[var(--dr-aqua)] ${tokens.clock}`}
        >
          --:--
        </bdi>
      </div>
    </div>
  );
};
