import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { pickActiveCountdownItem } from '../hooks/useCountdown';

/**
 * The Windows desktop capsule, drawn with the app's own design system (same card surface,
 * aqua/green/coral accents, Cairo + JetBrains Mono fonts). Hosted in a tiny WebView2 window by
 * DesktopCapsuleForm.cs, which sends the state; this page sends back its size, drag, menu and
 * open requests.
 */

interface CapsuleQueueItem {
  emoji: string;
  title: string;
  statusLabel?: string;
  clockLabel?: string;
  countdownText: string;
  isNow: boolean;
  isUrgent: boolean;
  targetEpochMs: number;
  durationSeconds?: number;
}

interface CapsuleState {
  emoji: string;
  title: string;
  countdownText: string;
  isNow: boolean;
  isUrgent: boolean;
  targetEpochMs: number;
  hasSecondaryTimer: boolean;
  secondaryEmoji: string;
  secondaryTitle: string;
  secondaryCountdownText: string;
  secondaryTargetEpochMs: number;
  secondaryIsNow: boolean;
  secondaryIsUrgent: boolean;
  upcomingQueue?: CapsuleQueueItem[];
  phoneBatteryPct: number;
  phoneCharging: boolean;
  phoneChargeLimitPct: number;
  phoneChargeEtaMin: number;
  orientation: string;
  size: string;
  shape?: string;
  radius?: number;
}

const EMPTY_STATE: CapsuleState = {
  emoji: '📅',
  title: 'إيقاع اليوم',
  countdownText: '--:--',
  isNow: false,
  isUrgent: false,
  targetEpochMs: 0,
  hasSecondaryTimer: false,
  secondaryEmoji: '💧',
  secondaryTitle: '',
  secondaryCountdownText: '',
  secondaryTargetEpochMs: 0,
  secondaryIsNow: false,
  secondaryIsUrgent: false,
  upcomingQueue: [],
  phoneBatteryPct: -1,
  phoneCharging: false,
  phoneChargeLimitPct: 90,
  phoneChargeEtaMin: -1,
  orientation: 'horizontal',
  size: 'md',
  shape: 'rounded',
  radius: 12,
};

type WebViewBridge = {
  postMessage: (msg: string) => void;
  addEventListener: (type: 'message', cb: (e: { data: unknown }) => void) => void;
  removeEventListener: (type: 'message', cb: (e: { data: unknown }) => void) => void;
};

function bridge(): WebViewBridge | undefined {
  return (window as Window & { chrome?: { webview?: WebViewBridge } }).chrome?.webview;
}

function post(msg: Record<string, unknown>) {
  try {
    bridge()?.postMessage(JSON.stringify(msg));
  } catch {
    // not hosted in WebView2 (e.g. opened in a normal browser for preview)
  }
}

function formatNumericCountdown(remainingMs: number): string {
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) return '00:00';
  const totalSec = Math.ceil(remainingMs / 1000);
  if (totalSec <= 0) return '00:00';
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Smooth clock from targetEpochMs: <H:MM:SS> when >= 1h, otherwise <MM:SS> down to 00:00. */
function liveClock(targetEpochMs: number, fallback: string, baseUrgent: boolean, nowMs: number) {
  if (!targetEpochMs || targetEpochMs <= 0) {
    const cleanFallback = !fallback || fallback === 'الآن' ? '00:00' : fallback;
    return { text: cleanFallback, urgent: baseUrgent };
  }
  const remMs = Math.max(0, targetEpochMs - nowMs);
  return {
    text: formatNumericCountdown(remMs),
    urgent: remMs <= 60_000,
  };
}

const accentClass = (urgent: boolean, now: boolean) =>
  urgent ? 'text-[#FF6B6B]' : now ? 'text-[var(--dr-success)]' : 'text-[var(--dr-aqua)]';

export const DesktopCapsule: React.FC = () => {
  const [state, setState] = useState<CapsuleState>(() => {
    if (new URLSearchParams(window.location.search).get('demo') === '1') {
      return {
        ...EMPTY_STATE,
        emoji: '🕌',
        title: 'صلاة العصر',
        targetEpochMs: Date.now() + 42 * 60_000,
        hasSecondaryTimer: true,
        secondaryEmoji: '💧',
        secondaryTitle: 'كوب مية',
        secondaryTargetEpochMs: Date.now() + 12 * 60_000,
        phoneBatteryPct: 82,
        phoneCharging: true,
        phoneChargeEtaMin: 18,
      };
    }
    return EMPTY_STATE;
  });
  const [nowMs, setNowMs] = useState(() => Date.now());
  const shellRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const b = bridge();
    if (!b) return;
    const onMsg = (e: { data: unknown }) => {
      const data = e.data as { type?: string; state?: Partial<CapsuleState> } | null;
      if (data?.type === 'capsule-state' && data.state) {
        setState((prev) => ({ ...prev, ...data.state }));
      }
    };
    b.addEventListener('message', onMsg);
    return () => b.removeEventListener('message', onMsg);
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);

  // Radii match Win11 DWM native rounding (ROUND = 8px, ROUNDSMALL = 4px).
  const shapeName = state.shape === 'pill' ? 'pill' : state.shape === 'compact' ? 'compact' : 'rounded';
  const shapeRadius = shapeName === 'pill' ? 999 : shapeName === 'compact' ? 4 : 8;

  // Natural size comes from measureRef (never the animated shell → no feedback loop).
  // Grow: report target first, then animate the shell. Shrink: animate first, report after it ends.
  useLayoutEffect(() => {
    const meas = measureRef.current;
    const shell = shellRef.current;
    if (!meas || !shell) return;
    let first = true;
    let raf = 0;
    let finishTimer = 0;
    let cur = { w: 0, h: 0 };
    let lastKey = '';
    const report = (w: number, h: number) => {
      const key = `${w}x${h}|${shapeName}|${shapeRadius}`;
      if (key === lastKey) return;
      lastKey = key;
      post({ type: 'capsule-size', w, h, radius: shapeRadius, shape: shapeName });
    };
    const setShell = (w: number, h: number) => {
      shell.style.width = `${w}px`;
      shell.style.height = `${h}px`;
      cur = { w, h };
    };
    const measure = () => {
      const r = meas.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      const nat = { w: Math.ceil(r.width), h: Math.ceil(r.height) };
      if (first) {
        // Sync, no animation: the window is hidden (page may not tick rAF) until this first report.
        first = false;
        shell.style.transition = 'none';
        setShell(nat.w, nat.h);
        report(nat.w, nat.h);
        requestAnimationFrame(() => {
          shell.style.transition = '';
        });
        return;
      }
      if (nat.w === cur.w && nat.h === cur.h) return;
      window.clearTimeout(finishTimer);
      report(Math.max(cur.w, nat.w), Math.max(cur.h, nat.h));
      setShell(nat.w, nat.h);
      finishTimer = window.setTimeout(() => report(nat.w, nat.h), 220);
    };
    const schedule = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        measure();
      });
    };
    const onEnd = (e: TransitionEvent) => {
      if (e.target !== shell || (e.propertyName !== 'width' && e.propertyName !== 'height')) return;
      window.clearTimeout(finishTimer);
      report(cur.w, cur.h);
    };
    shell.addEventListener('transitionend', onEnd);
    measure();
    const ro = new ResizeObserver(schedule);
    ro.observe(meas);
    void document.fonts?.ready.then(schedule);
    return () => {
      ro.disconnect();
      shell.removeEventListener('transitionend', onEnd);
      if (raf) cancelAnimationFrame(raf);
      window.clearTimeout(finishTimer);
    };
  }, [shapeName, shapeRadius]);

  const vertical = state.orientation === 'vertical';
  const size = state.size === 'sm' || state.size === 'lg' ? state.size : 'md';
  const tokens = {
    sm: { pad: vertical ? 'px-2.5 py-2' : 'px-3 py-1.5', gap: 'gap-2', emoji: 'text-sm', clock: 'text-xs', chip: 'text-xs' },
    md: { pad: vertical ? 'px-3 py-2.5' : 'px-3.5 py-2', gap: 'gap-2.5', emoji: 'text-base', clock: 'text-[13.5px]', chip: 'text-xs' },
    lg: { pad: vertical ? 'px-4 py-3' : 'px-4 py-2.5', gap: 'gap-3', emoji: 'text-lg', clock: 'text-base', chip: 'text-xs' },
  }[size];
  // Pill: symmetric padding on both axes.
  const pad = state.shape === 'pill' ? ({ sm: 'p-1.5', md: 'p-2', lg: 'p-2.5' } as const)[size] : tokens.pad;

  // Auto-roll to the next event in upcomingQueue immediately when primary finishes
  const activePrimary = pickActiveCountdownItem(
    {
      emoji: state.emoji,
      title: state.title,
      countdownText: state.countdownText,
      isNow: state.isNow,
      isUrgent: state.isUrgent,
      targetEpochMs: state.targetEpochMs,
    },
    state.upcomingQueue,
    nowMs
  );

  const primary = liveClock(
    activePrimary.targetEpochMs,
    activePrimary.countdownText,
    activePrimary.isUrgent,
    nowMs
  );

  const secondaryCandidate = state.hasSecondaryTimer
    ? pickActiveCountdownItem(
        {
          emoji: state.secondaryEmoji,
          title: state.secondaryTitle,
          countdownText: state.secondaryCountdownText,
          isNow: state.secondaryIsNow,
          isUrgent: state.secondaryIsUrgent,
          targetEpochMs: state.secondaryTargetEpochMs,
        },
        state.upcomingQueue?.filter(
          (q) => q.targetEpochMs > nowMs && q.targetEpochMs !== activePrimary.targetEpochMs
        ),
        nowMs
      )
    : null;

  const secondary =
    secondaryCandidate && (secondaryCandidate.targetEpochMs > nowMs || !secondaryCandidate.targetEpochMs)
      ? liveClock(
          secondaryCandidate.targetEpochMs,
          secondaryCandidate.countdownText,
          secondaryCandidate.isUrgent,
          nowMs
        )
      : null;

  const showBattery = state.phoneCharging && state.phoneBatteryPct >= 0;
  const batteryFull = showBattery && state.phoneBatteryPct >= state.phoneChargeLimitPct;
  // Thin spacer separator (no border classes): sits inside the same flex gap on both sides,
  // so spacing around it is identical before and after.
  const separator = (
    <span
      aria-hidden="true"
      className={`shrink-0 self-center rounded-full bg-white/15 ${vertical ? 'h-px w-5' : 'h-3.5 w-px'}`}
    />
  );

  const tooltip = [
    `${activePrimary.emoji} ${activePrimary.title || 'إيقاع اليوم'}`,
    secondary && secondaryCandidate?.title ? `${secondaryCandidate.emoji} ${secondaryCandidate.title}` : '',
    showBattery ? `⚡ بطارية الهاتف ${state.phoneBatteryPct}%` : '',
  ]
    .filter(Boolean)
    .join('\n');

  // Status ring ~35% alpha, matching accentClass colours (coral / success / aqua).
  const ringRgb = primary.urgent ? '255,107,107' : activePrimary.isNow ? '74,222,128' : '127,255,212';

  // Drag, double-click and right-click are handled natively (app-region: drag → HTCAPTION in WndProc).
  // Note: `title` tooltips don't show inside a drag region.
  return (
    <div
      title={tooltip}
      style={
        {
          borderRadius: shapeRadius,
          boxSizing: 'border-box',
          background: '#000000',
          WebkitAppRegion: 'drag',
          appRegion: 'drag',
        } as React.CSSProperties
      }
      className="fixed inset-0 flex items-center justify-center overflow-hidden select-none whitespace-nowrap"
    >
      <style>{'@keyframes dr-capsule-pulse{0%,100%{opacity:1}50%{opacity:.35}}'}</style>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          borderRadius: shapeRadius,
          boxShadow: `inset 0 0 0 1px rgba(255,255,255,.08), inset 0 1px 0 rgba(255,255,255,.05), inset 0 0 0 2px rgba(${ringRgb},.35)`,
          animation: primary.urgent ? 'dr-capsule-pulse 2s ease-in-out infinite' : undefined,
        }}
      />
      <div
        ref={shellRef}
        className="flex shrink-0 items-center justify-center overflow-hidden"
        style={{ transition: 'width 160ms ease-out, height 160ms ease-out' }}
      >
      <div
        ref={measureRef}
        className={`inline-flex shrink-0 items-center justify-center ${vertical ? 'flex-col' : 'flex-row'} ${pad} ${tokens.gap}`}
      >
      <div className="inline-flex items-center justify-center gap-1.5">
        <span className={`${tokens.emoji} grid h-[1.15em] w-[1.15em] place-items-center leading-none`}>{activePrimary.emoji}</span>
        <span dir="ltr" className={`font-digits font-bold tracking-tight tabular-nums leading-none ${tokens.clock} ${accentClass(primary.urgent, activePrimary.isNow)}`}>
          {primary.text}
        </span>
      </div>

      {secondary && secondaryCandidate && (
        <>
          {separator}
          <div className="inline-flex items-center justify-center gap-1.5">
            <span className={`${tokens.emoji} grid h-[1.15em] w-[1.15em] place-items-center leading-none`}>{secondaryCandidate.emoji}</span>
            <span
              dir="ltr"
              className={`font-digits font-bold tracking-tight tabular-nums leading-none ${tokens.clock} ${accentClass(secondary.urgent, secondaryCandidate.isNow)}`}
            >
              {secondary.text}
            </span>
          </div>
        </>
      )}

      {showBattery && (
        <>
          {separator}
          <div className="inline-flex items-center justify-center">
          <span
            dir="ltr"
            className={`font-semibold leading-none ${tokens.chip} ${
              batteryFull ? 'text-[var(--dr-success)]' : 'text-[var(--dr-aqua)]'
            }`}
          >
            ⚡{state.phoneBatteryPct}%{state.phoneChargeEtaMin > 0 ? ` · ${state.phoneChargeEtaMin}د` : ''}
          </span>
          </div>
        </>
      )}
      </div>
      </div>
    </div>
  );
};
