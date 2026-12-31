import React from 'react';
import { Eye, Zap } from 'lucide-react';
import { pickActiveCountdownItem } from '../../hooks/useCountdown';
import type { PhoneBatteryTelemetry } from '../../types/dayrhythm';
import { resolveDigitalClock, type CapsuleTrackInfo } from './types';
import { FluentEmoji } from '../FluentEmoji';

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

export const CapsuleHiddenTrigger: React.FC<{ onShow: () => void }> = ({ onShow }) => (
  <button
    type="button"
    onClick={onShow}
    className="dr-press glass-pill flex min-h-[44px] px-4 py-2 text-xs font-medium items-center gap-2 cursor-pointer"
    title="إظهار كبسولة سطح المكتب العائمة"
  >
    <Eye strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
    <span>إظهار الكبسولة</span>
  </button>
);

export const CapsuleDualTaskSegment: React.FC<{
  isVertical: boolean;
  clockCls: string;
  activeTask: CapsuleTrackInfo;
  activeTaskClock: string;
  activeTaskUrgent: boolean;
}> = ({ isVertical, clockCls, activeTask, activeTaskClock, activeTaskUrgent }) => {
  const taskEmoji = activeTask.emoji ?? '';
  return (
    <>
      <span
        className={
          isVertical
            ? 'w-full h-px bg-hairline shrink-0'
            : 'h-3.5 w-px bg-hairline shrink-0'
        }
      />
      <div
        className="flex items-center gap-1.5"
        title={`${activeTask.title}${activeTask.clockLabel ? ` — الساعة ${activeTask.clockLabel}` : ''} · ${activeTask.statusLabel ?? ''}`}
      >
        {taskEmoji && <FluentEmoji emoji={taskEmoji} size={16} className="shrink-0" />}
        <bdi
          dir={/^\d/.test(activeTaskClock) ? 'ltr' : 'rtl'}
          className={`${clockCls} ${
            activeTaskUrgent
              ? 'text-[var(--dr-danger)]'
              : activeTask.isNow
                ? 'text-[var(--dr-success)]'
                : taskEmoji === '💧'
                  ? 'text-sky-300'
                  : 'text-amber-300'
          }`}
        >
          {activeTaskClock || activeTask.title}
        </bdi>
      </div>
    </>
  );
};

export const CapsuleBatteryBadge: React.FC<{
  isVertical: boolean;
  phoneBattery: PhoneBatteryTelemetry;
  phoneReachedLimit: boolean;
  phoneEtaShort: string;
}> = ({ isVertical, phoneBattery, phoneReachedLimit, phoneEtaShort }) => (
  <span
    className={`flex items-center gap-1 font-digits text-xs font-bold ${
      isVertical ? 'border-t border-hairline pt-1.5' : 'border-s border-hairline ps-2'
    } ${phoneReachedLimit ? 'text-[var(--dr-success)]' : 'text-amber-300 sun:text-amber-700'}`}
    title={`بطارية ${phoneBattery.deviceLabel}: ${phoneBattery.levelPct}%${phoneEtaShort ? ` · متبقي ${phoneEtaShort}` : ''} (الحد ${phoneBattery.chargeLimitPct}%)`}
  >
    <Zap strokeWidth={1.75} className="w-4 h-4 shrink-0" />
    <bdi dir="ltr">{phoneBattery.levelPct}%</bdi>
    {phoneEtaShort && (
      <span className="text-xs opacity-85">
        · <bdi dir="ltr">{phoneEtaShort}</bdi>
      </span>
    )}
  </span>
);
