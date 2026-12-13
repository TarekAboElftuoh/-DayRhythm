import React from 'react';
import { Eye, SlidersHorizontal, Zap } from 'lucide-react';
import { pickActiveCountdownItem } from '../../hooks/useCountdown';
import type { PhoneBatteryTelemetry } from '../../types/dayrhythm';
import {
  resolveDigitalClock,
  type CapsulePrefs,
  type CapsuleTrackInfo,
  type FloatingPiPCapsuleProps,
} from './types';
import { CapsulePopover } from './CapsulePopover';
import { FluentEmoji } from '../FluentEmoji';
import type { getCapsuleSizeTokens } from '../capsule/capsuleHelpers';

export interface ComputedCapsuleTimers {
  activePrimary: CapsuleTrackInfo;
  activePrimaryClock: string;
  activePrimaryUrgent: boolean;
  activeTask: CapsuleTrackInfo | null;
  activeTaskClock: string;
  activeTaskUrgent: boolean;
}

function resolveTrackClock(track: CapsuleTrackInfo, nowTickMs: number): string {
  if (track.targetEpochMs > 0) {
    return resolveDigitalClock(track.targetEpochMs, track.countdownText, nowTickMs);
  }
  const trimmed = track.countdownText.trim();
  if (!trimmed || trimmed === '00:00') return '';
  if (trimmed === 'اليوم') return trimmed;
  return resolveDigitalClock(0, trimmed, nowTickMs);
}

export function computeCapsuleTimers(params: {
  hasDualTimers: boolean;
  calendarTrack?: CapsuleTrackInfo | null;
  taskTrack?: CapsuleTrackInfo | null;
  fallbackPrimary: CapsuleTrackInfo;
  upcomingQueue: CapsuleTrackInfo[];
  nowTickMs: number;
}): ComputedCapsuleTimers {
  const { hasDualTimers, calendarTrack, taskTrack, fallbackPrimary, upcomingQueue, nowTickMs } = params;
  const primaryTrack: CapsuleTrackInfo = hasDualTimers && calendarTrack ? calendarTrack : fallbackPrimary;
  const activePrimary = pickActiveCountdownItem(primaryTrack, upcomingQueue, nowTickMs);
  const activePrimaryRemMs = activePrimary.targetEpochMs > 0 ? Math.max(0, activePrimary.targetEpochMs - nowTickMs) : 0;
  const activePrimaryClock = resolveTrackClock(activePrimary, nowTickMs);
  const activePrimaryUrgent = activePrimary.targetEpochMs > 0 ? activePrimaryRemMs <= 60_000 : activePrimary.isUrgent;

  const activeTask = taskTrack
    ? pickActiveCountdownItem(
        taskTrack,
        upcomingQueue.filter((q) => q.targetEpochMs > nowTickMs && q.targetEpochMs !== activePrimary.targetEpochMs),
        nowTickMs
      )
    : null;
  const activeTaskRemMs = activeTask && activeTask.targetEpochMs > 0 ? Math.max(0, activeTask.targetEpochMs - nowTickMs) : 0;
  const activeTaskClock = activeTask ? resolveTrackClock(activeTask, nowTickMs) : '';
  const activeTaskUrgent = Boolean(activeTask && (activeTask.targetEpochMs > 0 ? activeTaskRemMs <= 60_000 : activeTask.isUrgent));

  return {
    activePrimary,
    activePrimaryClock,
    activePrimaryUrgent,
    activeTask,
    activeTaskClock,
    activeTaskUrgent,
  };
}

export interface CapsuleInlineSurfaceProps {
  visible: boolean;
  onShow: () => void;
  onHide: () => void;
  menuOpen: boolean;
  setMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  isVertical: boolean;
  shapeRoundCls: string;
  sizeTokens: ReturnType<typeof getCapsuleSizeTokens>;
  hasDualTimers: boolean;
  statusLabel: string;
  timers: ComputedCapsuleTimers;
  phoneBatteryFresh: boolean;
  phoneBattery?: PhoneBatteryTelemetry | null;
  phoneReachedLimit: boolean;
  phoneEtaShort: string;
  prefs: CapsulePrefs;
  onUpdatePrefs: (patch: Partial<CapsulePrefs>) => void;
  quickDoneFlash: string | null;
  onFlashQuickDone: (msg: string) => void;
  onQuickLogWater?: () => void;
  nextMedicationQuick?: FloatingPiPCapsuleProps['nextMedicationQuick'];
  onQuickTakeMedication?: FloatingPiPCapsuleProps['onQuickTakeMedication'];
  upcomingQueue: CapsuleTrackInfo[];
  nowTickMs: number;
  supportsDesktopPopout: boolean;
  onOpenPopout: () => void;
  onOpenDashboard: () => void;
}

export const CapsuleInlineSurface: React.FC<CapsuleInlineSurfaceProps> = ({
  visible,
  onShow,
  onHide,
  menuOpen,
  setMenuOpen,
  isVertical,
  shapeRoundCls,
  sizeTokens,
  hasDualTimers,
  statusLabel,
  timers,
  phoneBatteryFresh,
  phoneBattery,
  phoneReachedLimit,
  phoneEtaShort,
  prefs,
  onUpdatePrefs,
  quickDoneFlash,
  onFlashQuickDone,
  onQuickLogWater,
  nextMedicationQuick,
  onQuickTakeMedication,
  upcomingQueue,
  nowTickMs,
  supportsDesktopPopout,
  onOpenPopout,
  onOpenDashboard,
}) => {
  const { activePrimary, activePrimaryClock, activePrimaryUrgent, activeTask, activeTaskClock, activeTaskUrgent } = timers;
  const isIdleSignedOut =
    !activePrimary.title && !activePrimaryClock && !activeTask && upcomingQueue.length === 0 && !phoneBatteryFresh;
  if (isIdleSignedOut) return null;

  if (!visible) {
    return (
      <button
        type="button"
        onClick={onShow}
        className="glass-pill flex min-h-[44px] px-4 py-2 text-xs font-medium items-center gap-2 cursor-pointer"
        title="إظهار كبسولة سطح المكتب العائمة"
      >
        <Eye strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
        <span>إظهار الكبسولة</span>
      </button>
    );
  }

  const primaryEmoji = activePrimary.emoji;
  const taskEmoji = activeTask?.emoji ?? '';
  const primaryTitleText = activePrimary.title || activePrimary.statusLabel || statusLabel;

  return (
    <div
      onContextMenu={(e) => { e.preventDefault(); setMenuOpen((v) => !v); }}
      className="flex items-end gap-2"
    >
      <div
        className={`flex ${isVertical ? 'flex-col items-center' : 'flex-row items-center'} ${shapeRoundCls} ${sizeTokens.shellGap} ${sizeTokens.shellPad} glass-card`}
        title={
          hasDualTimers && activeTask
            ? `${activePrimary.title}${activePrimaryClock ? ` (${activePrimaryClock})` : ''} · ${activeTask.title}${activeTaskClock ? ` (${activeTaskClock})` : ''}`
            : `${activePrimary.title} · ${activePrimary.statusLabel ?? statusLabel}`
        }
      >
        <div className="flex items-center gap-1.5" title={`${activePrimary.title}${activePrimary.clockLabel ? ` (${activePrimary.clockLabel})` : ''} · ${activePrimary.statusLabel ?? statusLabel}`}>
          {primaryEmoji && <FluentEmoji emoji={primaryEmoji} size={16} className="shrink-0" />}
          {activePrimaryClock ? (
            <bdi
              dir={/^\d/.test(activePrimaryClock) ? 'ltr' : 'rtl'}
              className={`${sizeTokens.clockCls} ${activePrimaryUrgent ? 'text-[#FF6B6B]' : activePrimary.isNow ? 'text-[var(--dr-success)]' : 'text-[var(--dr-aqua)]'}`}
            >
              {activePrimaryClock}
            </bdi>
          ) : (
            <span className="text-xs font-medium text-[var(--text-muted)] whitespace-nowrap">
              {primaryTitleText}
            </span>
          )}
        </div>

        {hasDualTimers && activeTask && (
          <>
            <span className={isVertical ? 'w-full h-px bg-white/10 [html.theme-sun_&]:bg-[var(--sun-hairline)] shrink-0' : 'h-3.5 w-px bg-white/10 [html.theme-sun_&]:bg-[var(--sun-hairline)] shrink-0'} />
            <div className="flex items-center gap-1.5" title={`${activeTask.title}${activeTask.clockLabel ? ` — الساعة ${activeTask.clockLabel}` : ''} · ${activeTask.statusLabel ?? ''}`}>
              {taskEmoji && <FluentEmoji emoji={taskEmoji} size={16} className="shrink-0" />}
              <bdi
                dir={/^\d/.test(activeTaskClock) ? 'ltr' : 'rtl'}
                className={`${sizeTokens.clockCls} ${activeTaskUrgent ? 'text-[#FF6B6B]' : activeTask.isNow ? 'text-[var(--dr-success)]' : taskEmoji === '💧' ? 'text-sky-300' : 'text-amber-300'}`}
              >
                {activeTaskClock || activeTask.title}
              </bdi>
            </div>
          </>
        )}

        {phoneBatteryFresh && phoneBattery && (
          <span
            className={`flex items-center gap-1 font-digits text-xs font-bold ${isVertical ? 'border-t border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] pt-1.5' : 'border-s border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] ps-2'} ${phoneReachedLimit ? 'text-[var(--dr-success)]' : 'text-amber-300 [html.theme-sun_&]:text-amber-700'}`}
            title={`بطارية ${phoneBattery.deviceLabel}: ${phoneBattery.levelPct}%${phoneEtaShort ? ` · متبقي ${phoneEtaShort}` : ''} (الحد ${phoneBattery.chargeLimitPct}%)`}
          >
            <Zap strokeWidth={1.75} className="w-4 h-4 shrink-0" />
            <bdi dir="ltr">{phoneBattery.levelPct}%</bdi>
            {phoneEtaShort && <span className="text-xs opacity-85">· <bdi dir="ltr">{phoneEtaShort}</bdi></span>}
          </span>
        )}

        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          className={`flex min-h-11 min-w-11 items-center justify-center rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-white/10 [html.theme-sun_&]:hover:bg-[var(--sun-hover)] transition-colors cursor-pointer ${isVertical ? 'w-full border-t border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)]' : ''}`}
          aria-label="خيارات الكبسولة"
          title="خيارات الكبسولة"
        >
          <SlidersHorizontal strokeWidth={1.75} className="w-4 h-4" />
        </button>
      </div>

      <CapsulePopover
        isOpen={menuOpen}
        prefs={prefs}
        onUpdatePrefs={onUpdatePrefs}
        quickDoneFlash={quickDoneFlash}
        onFlashQuickDone={onFlashQuickDone}
        onQuickLogWater={onQuickLogWater}
        nextMedicationQuick={nextMedicationQuick}
        onQuickTakeMedication={onQuickTakeMedication}
        upcomingQueue={upcomingQueue}
        nowTickMs={nowTickMs}
        supportsDesktopPopout={supportsDesktopPopout}
        onOpenPopout={onOpenPopout}
        onOpenDashboard={onOpenDashboard}
        onHideCapsule={onHide}
        onCloseMenu={() => setMenuOpen(false)}
      />
    </div>
  );
};
