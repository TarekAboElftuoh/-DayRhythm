import React, { useRef } from 'react';
import '../styles/widget-glass-shimmer.css';
import { resolveCapsuleFocus } from './capsuleFocus';
import { CapsuleFocusRow } from './CapsuleFocusRow';
import { capsuleShellClass, resolveCapsuleView } from './capsuleModel';
import { postCapsuleMessage, useCapsuleHost } from './useCapsuleHost';

/**
 * Windows desktop capsule drawn with DayRhythm's Dark/Sun glass system.
 * Hosted in a tiny WebView2 window by DesktopCapsuleForm.cs; exchanges state,
 * size, drag, menu and open messages via useCapsuleHost.
 */

const SHAPE_RADIUS = 12;

const accentClass = (urgent: boolean, now: boolean) =>
  urgent
    ? 'text-[var(--status-danger)]'
    : now
      ? 'text-[var(--status-success)]'
      : 'text-[var(--dr-aqua)]';

export const DesktopCapsule: React.FC = () => {
  const shellRef = useRef<HTMLDivElement>(null);
  const { state, nowMs, docVisible } = useCapsuleHost(shellRef, SHAPE_RADIUS);

  const vertical = state.orientation === 'vertical';
  const size = state.size === 'sm' || state.size === 'lg' ? state.size : 'md';
  const tokens = {
    sm: { pad: vertical ? 'px-2 py-2' : 'px-3 py-1', gap: 'gap-2', emoji: 'text-sm', clock: 'text-xs', chip: 'text-xs' },
    md: { pad: vertical ? 'px-3 py-2' : 'px-3 py-2', gap: 'gap-2', emoji: 'text-base', clock: 'text-[13.5px]', chip: 'text-xs' },
    lg: { pad: vertical ? 'px-4 py-3' : 'px-4 py-2', gap: 'gap-3', emoji: 'text-lg', clock: 'text-base', chip: 'text-xs' },
  }[size];

  const {
    activePrimary,
    primary,
    secondaryCandidate,
    secondary,
    showBattery,
    batteryFull,
    tooltip,
  } = resolveCapsuleView(state, nowMs);
  const focus = resolveCapsuleFocus(state.focusSession, nowMs);

  const divider = vertical
    ? 'border-t border-[var(--border-subtle)] pt-2'
    : 'border-s border-[var(--border-subtle)] ps-2';

  return (
    <div
      ref={shellRef}
      title={tooltip}
      role={focus ? 'group' : 'button'}
      tabIndex={0}
      aria-label="فتح لوحة إيقاع اليوم"
      aria-haspopup="menu"
      data-shimmer-paused={docVisible && state.shimmerEnabled !== false ? 'false' : 'true'}
      onKeyDown={(e) => {
        if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
          e.preventDefault();
          postCapsuleMessage({ type: 'capsule-menu', keyboard: true });
        } else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          if (!e.repeat) postCapsuleMessage({ type: 'capsule-open' });
        }
      }}
      onMouseDown={(e) => {
        if (e.button === 0 && e.detail === 1) postCapsuleMessage({ type: 'capsule-drag' });
      }}
      onDoubleClick={() => postCapsuleMessage({ type: 'capsule-open' })}
      onContextMenu={(e) => {
        e.preventDefault();
        postCapsuleMessage({ type: 'capsule-menu' });
      }}
      style={{ borderRadius: SHAPE_RADIUS }}
      className={`${capsuleShellClass(state.shimmerEnabled)} inline-flex ${vertical ? 'flex-col items-stretch' : 'flex-row items-center'} ${tokens.pad} ${tokens.gap} cursor-grab active:cursor-grabbing whitespace-nowrap`}
    >
      <div className="inline-flex items-center gap-2">
        <span className={`${tokens.emoji} leading-none`}>{activePrimary.emoji}</span>
        <span className={`font-digits font-semibold tabular-nums ${tokens.clock} ${accentClass(primary.urgent, activePrimary.isNow)}`}>
          <bdi dir="ltr">{primary.text}</bdi>
        </span>
      </div>

      {secondary && secondaryCandidate && (
        <div className={`inline-flex items-center gap-2 ${divider}`}>
          <span className={`${tokens.emoji} leading-none`}>{secondaryCandidate.emoji}</span>
          <span
            className={`font-digits font-semibold tabular-nums ${tokens.clock} ${accentClass(secondary.urgent, secondaryCandidate.isNow)}`}
          >
            <bdi dir="ltr">{secondary.text}</bdi>
          </span>
        </div>
      )}

      {focus && <CapsuleFocusRow focus={focus} divider={divider} />}

      {showBattery && (
        <div className={`inline-flex items-center ${divider}`}>
          <span
            className={`rounded-full px-2 py-0.5 font-semibold tabular-nums ${tokens.chip} ${
              batteryFull
                ? 'bg-[var(--status-success)]/15 text-[var(--status-success)]'
                : 'bg-[var(--dr-aqua)]/12 text-[var(--dr-aqua)]'
            }`}
          >
            ⚡<bdi dir="ltr">{state.phoneBatteryPct}%</bdi>
            {state.phoneChargeEtaMin > 0 ? <> · <bdi dir="ltr">{state.phoneChargeEtaMin}</bdi>د</> : ''}
          </span>
        </div>
      )}
    </div>
  );
};
