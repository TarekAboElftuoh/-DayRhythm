import React from 'react';
import type { CapsuleOrientation, CapsuleSize } from '../../types/dayrhythm';
import '../../styles/widget-glass-shimmer.css';

interface CapsulePreviewProps {
  orientation: CapsuleOrientation;
  size: CapsuleSize;
  shimmerEnabled: boolean;
}

const SIZE_SHELL: Record<CapsuleSize, { h: string; v: string; title: string; clock: string }> = {
  sm: { h: 'px-3 py-1.5 gap-2.5', v: 'px-3 py-2 w-[112px]', title: 'text-[11px]', clock: 'text-xs' },
  md: { h: 'px-4 py-2 gap-3', v: 'px-3.5 py-2.5 w-[132px]', title: 'text-xs', clock: 'text-sm' },
  lg: { h: 'px-5 py-2.5 gap-4', v: 'px-4 py-3 w-[152px]', title: 'text-sm', clock: 'text-base' },
};

/** Live preview stage rendering the real `dr-capsule-surface` with orientation, size, and shimmer state. */
export const CapsulePreview: React.FC<CapsulePreviewProps> = ({
  orientation,
  size,
  shimmerEnabled,
}) => {
  const isVertical = orientation === 'vertical';
  const tokens = SIZE_SHELL[size] ?? SIZE_SHELL.md;
  const shimmerCls = shimmerEnabled ? 'dr-widget-shimmer' : '';

  return (
    <div
      aria-hidden="true"
      className="flex min-h-[112px] w-full items-center justify-center rounded-xl border border-[var(--border-locked)] bg-[var(--bg-surface)] px-4 py-3"
    >
      <div
        dir="rtl"
        className={`dr-capsule-surface ${shimmerCls} rounded-2xl ${
          isVertical
            ? `flex flex-col items-center text-center gap-1 ${tokens.v}`
            : `inline-flex items-center ${tokens.h}`
        }`}
      >
        <span className="inline-flex h-2 w-2 shrink-0 rounded-full bg-[var(--dr-aqua)]" />
        <div className={isVertical ? 'space-y-0.5' : 'min-w-0'}>
          <div className={`font-semibold leading-tight text-[var(--text-primary)] ${tokens.title}`}>
            جلسة عمل عميق
          </div>
          <div className="text-[11px] text-[var(--text-muted)]">القادم · العصر</div>
        </div>
        <bdi
          dir="ltr"
          className={`font-mono-tabular font-bold text-[var(--dr-aqua)] ${tokens.clock}`}
        >
          18:45
        </bdi>
      </div>
    </div>
  );
};
