import React from 'react';
import { SlidersHorizontal } from 'lucide-react';
import type { PhoneBatteryTelemetry } from '../../types/dayrhythm';
import type { CapsulePrefs, CapsuleTrackInfo, FloatingPiPCapsuleProps } from './types';
import { CapsulePopover } from './CapsulePopover';
import { FluentEmoji } from '../FluentEmoji';
import type { getCapsuleSizeTokens } from '../capsule/capsuleHelpers';
import {
  CapsuleBatteryBadge,
  CapsuleDualTaskSegment,
  CapsuleHiddenTrigger,
  computeCapsuleTimers,
  type ComputedCapsuleTimers,
} from './CapsuleInlineParts';

export {
  CapsuleBatteryBadge,
  CapsuleDualTaskSegment,
  CapsuleHiddenTrigger,
  computeCapsuleTimers,
  type ComputedCapsuleTimers,
};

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
    return <CapsuleHiddenTrigger onShow={onShow} />;
  }

  const primaryEmoji = activePrimary.emoji;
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
        <div
          className="flex items-center gap-1.5"
          title={`${activePrimary.title}${activePrimary.clockLabel ? ` (${activePrimary.clockLabel})` : ''} · ${activePrimary.statusLabel ?? statusLabel}`}
        >
          {primaryEmoji && <FluentEmoji emoji={primaryEmoji} size={16} className="shrink-0" />}
          {activePrimaryClock ? (
            <bdi
              dir={/^\d/.test(activePrimaryClock) ? 'ltr' : 'rtl'}
              className={`${sizeTokens.clockCls} ${activePrimaryUrgent ? 'text-[var(--dr-danger)]' : activePrimary.isNow ? 'text-[var(--dr-success)]' : 'text-[var(--dr-aqua)]'}`}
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
          <CapsuleDualTaskSegment
            isVertical={isVertical}
            clockCls={sizeTokens.clockCls}
            activeTask={activeTask}
            activeTaskClock={activeTaskClock}
            activeTaskUrgent={activeTaskUrgent}
          />
        )}

        {phoneBatteryFresh && phoneBattery && (
          <CapsuleBatteryBadge
            isVertical={isVertical}
            phoneBattery={phoneBattery}
            phoneReachedLimit={phoneReachedLimit}
            phoneEtaShort={phoneEtaShort}
          />
        )}

        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          className={`dr-press dr-press--chip flex min-h-11 min-w-11 items-center justify-center rounded-full text-[var(--text-muted)] hover:text-ink hover:bg-track sun:hover:bg-[var(--sun-hover)] cursor-pointer ${isVertical ? 'w-full border-t border-hairline' : ''}`}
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
