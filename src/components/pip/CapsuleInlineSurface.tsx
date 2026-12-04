import React from 'react';
import { Eye, GripHorizontal, SlidersHorizontal, Zap } from 'lucide-react';
import { pickActiveCountdownItem } from '../../hooks/useCountdown';
import type { PhoneBatteryTelemetry } from '../../types/dayrhythm';
import {
  resolveDigitalClock,
  type CapsulePrefs,
  type CapsuleTrackInfo,
  type FloatingPiPCapsuleProps,
} from './types';
import { CapsulePopover } from './CapsulePopover';
import type { getCapsuleSizeTokens } from '../capsule/capsuleHelpers';

export interface ComputedCapsuleTimers {
  activePrimary: CapsuleTrackInfo;
  activePrimaryClock: string;
  activePrimaryUrgent: boolean;
  activeTask: CapsuleTrackInfo | null;
  activeTaskClock: string;
  activeTaskUrgent: boolean;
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
  const activePrimaryClock = resolveDigitalClock(activePrimary.targetEpochMs, activePrimary.countdownText, nowTickMs);
  const activePrimaryUrgent = activePrimary.targetEpochMs > 0 ? activePrimaryRemMs <= 60_000 : activePrimary.isUrgent;

  const activeTask = taskTrack
    ? pickActiveCountdownItem(
        taskTrack,
        upcomingQueue.filter((q) => q.targetEpochMs > nowTickMs && q.targetEpochMs !== activePrimary.targetEpochMs),
        nowTickMs
      )
    : null;
  const activeTaskRemMs = activeTask && activeTask.targetEpochMs > 0 ? Math.max(0, activeTask.targetEpochMs - nowTickMs) : 0;
  const activeTaskClock = activeTask
    ? resolveDigitalClock(activeTask.targetEpochMs, activeTask.countdownText, nowTickMs)
    : '';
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
  offset: { x: number; y: number };
  handlePointerDown: React.PointerEventHandler<HTMLDivElement>;
  handlePointerMove: React.PointerEventHandler<HTMLDivElement>;
  handlePointerUp: React.PointerEventHandler<HTMLDivElement>;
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
  offset,
  handlePointerDown,
  handlePointerMove,
  handlePointerUp,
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
  if (!visible) {
    return (
      <button
        type="button"
        onClick={onShow}
        className="hidden md:flex fixed bottom-4 start-4 z-40 rounded-full border border-white/[0.12] bg-gradient-to-b from-[#10151E] to-[#07080B] px-3.5 py-2 text-xs font-medium text-zinc-200 hover:border-[#7FFFD4]/50 hover:text-[var(--dr-aqua)] items-center gap-1.5 shadow-[0_8px_28px_rgba(0,0,0,0.65)] transition-colors cursor-pointer"
        title="إظهار كبسولة سطح المكتب العائمة"
      >
        <Eye strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
        <span>إظهار الكبسولة</span>
      </button>
    );
  }

  const { activePrimary, activePrimaryClock, activePrimaryUrgent, activeTask, activeTaskClock, activeTaskUrgent } = timers;

  return (
    <div
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onContextMenu={(e) => { e.preventDefault(); setMenuOpen((v) => !v); }}
      style={{ transform: `translate3d(${offset.x}px, ${offset.y}px, 0)` }}
      className="hidden md:block fixed bottom-5 start-5 z-40 select-none touch-none"
    >
      <div
        className={`flex ${isVertical ? 'flex-col items-center' : 'flex-row items-center'} ${shapeRoundCls} ${sizeTokens.shellGap} ${sizeTokens.shellPad} border border-[#7FFFD4]/[0.16] border-t-[#7FFFD4]/[0.32] bg-gradient-to-b from-black to-[rgba(5,14,14,0.92)] shadow-[0_12px_36px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.08)] hover:border-[#7FFFD4]/40 transition-colors cursor-grab active:cursor-grabbing`}
        title={
          hasDualTimers && activeTask
            ? `${activePrimary.title} (${activePrimaryClock}) · ${activeTask.title} (${activeTaskClock})`
            : `${activePrimary.title} · ${activePrimary.statusLabel ?? statusLabel}`
        }
      >
        <GripHorizontal strokeWidth={1.75} className="w-4 h-4 text-[#94B8B2] shrink-0" />
        <div className="flex items-center gap-1.5" title={`${activePrimary.title}${activePrimary.clockLabel ? ` (${activePrimary.clockLabel})` : ''} · ${activePrimary.statusLabel ?? statusLabel}`}>
          <span className={sizeTokens.emojiCls}>{activePrimary.emoji}</span>
          <span dir="ltr" className={`${sizeTokens.clockCls} ${activePrimaryUrgent ? 'text-[#FF6B6B]' : activePrimary.isNow ? 'text-[var(--dr-success)]' : 'text-[var(--dr-aqua)]'}`}>
            {activePrimaryClock}
          </span>
        </div>

        {hasDualTimers && activeTask && (
          <>
            <span className={isVertical ? 'w-full h-px bg-white/[0.08] shrink-0' : 'h-3.5 w-px bg-white/[0.12] shrink-0'} />
            <div className="flex items-center gap-1.5" title={`${activeTask.title}${activeTask.clockLabel ? ` — الساعة ${activeTask.clockLabel}` : ''} · ${activeTask.statusLabel ?? ''}`}>
              <span className={sizeTokens.emojiCls}>{activeTask.emoji}</span>
              <span dir="ltr" className={`${sizeTokens.clockCls} ${activeTaskUrgent ? 'text-[#FF6B6B]' : activeTask.isNow ? 'text-[var(--dr-success)]' : activeTask.emoji === '💧' ? 'text-sky-300' : 'text-amber-300'}`}>
                {activeTaskClock}
              </span>
            </div>
          </>
        )}

        {phoneBatteryFresh && phoneBattery && (
          <span
            className={`flex items-center gap-1 font-digits text-xs font-bold ${isVertical ? 'border-t border-white/[0.08] pt-1.5' : 'border-s border-white/[0.12] ps-2'} ${phoneReachedLimit ? 'text-[var(--dr-success)]' : 'text-amber-300'}`}
            title={`بطارية ${phoneBattery.deviceLabel}: ${phoneBattery.levelPct}%${phoneEtaShort ? ` · متبقي ${phoneEtaShort}` : ''} (الحد ${phoneBattery.chargeLimitPct}%)`}
          >
            <Zap strokeWidth={1.75} className="w-4 h-4 shrink-0" />
            <span>{phoneBattery.levelPct}%</span>
            {phoneEtaShort && <span className="text-xs opacity-85">· {phoneEtaShort}</span>}
          </span>
        )}

        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          className={`rounded-full text-zinc-500 hover:text-zinc-100 hover:bg-white/[0.06] transition-colors cursor-pointer ${isVertical ? 'w-full border-t border-white/[0.08] pt-1 flex items-center justify-center' : 'p-1'}`}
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
