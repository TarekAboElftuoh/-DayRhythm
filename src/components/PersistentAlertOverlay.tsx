import React, { useEffect, useRef, useState } from 'react';
import { Check, Droplets, Pill } from 'lucide-react';
import { hasPlayedAlertId, playTaskSignature, unlockAudioContext } from '../engines/audioEngine';
import { SoundRepeatSetting, TaskSoundCategory } from '../types/dayrhythm';
import type { SoundFamily } from '../engines/audio/soundRegistry';
import { FluentEmoji } from './FluentEmoji';
import { cancelVibration, vibratePattern } from '../services/hapticBridge';
import type { SunHabitFusionPayload } from '../engines/rhythm/sunHabitFusion';
import { AlertCard, type AlertCardAction } from './AlertCard';

export interface PersistentAlertItem {
  id: string;
  emoji: string;
  title: string;
  description?: string;
  sourceLabel: string;
  time12h: string;
  category: TaskSoundCategory;
  createdAtMs: number;
  durationMs: number;
  isContinuous?: boolean;
  repeatCount?: SoundRepeatSetting;
  /** Sound settings resolved at present time, so a replay honors them. */
  ringPauseSeconds?: number;
  soundKey?: string;
  soundFamily?: SoundFamily;
  queuedCount?: number;
  isHydration?: boolean;
  medicationId?: string;
  medicationDoseTime24?: string;
  taskId?: string;
  taskListId?: string;
  blockId?: string;
  occurrenceKey?: string;
  /** Present when a sun-anchored habit and its sun session are fused into this single alert. */
  fusion?: SunHabitFusionPayload;
}

interface PersistentAlertOverlayProps {
  alert: PersistentAlertItem | null;
  defaultSnoozeMinutes?: number;
  allowVibration?: boolean;
  onDismiss: (opts?: { occurrenceKey?: string; completeLocal?: () => void }) => void;
  onAutoSnooze?: (alert: PersistentAlertItem, minutes: number) => void;
  onConfirmWater?: () => void;
  onConfirmMedication?: (medicationId: string, doseTime24?: string) => void;
  onCompleteTask?: (taskId: string, taskListId: string) => void;
  onSnoozeAlert?: (alert: PersistentAlertItem, minutes: number) => void;
}

export const PersistentAlertOverlay: React.FC<PersistentAlertOverlayProps> = ({
  alert,
  defaultSnoozeMinutes = 5,
  allowVibration = true,
  onDismiss,
  onAutoSnooze,
  onConfirmWater,
  onConfirmMedication,
  onCompleteTask,
  onSnoozeAlert,
}) => {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const snoozeMin = defaultSnoozeMinutes === 10 || defaultSnoozeMinutes === 15 ? defaultSnoozeMinutes : 5;
  const lastVibratedAlertIdRef = useRef<string | null>(null);
  const lastSoundAlertIdRef = useRef<string | null>(null);
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;
  const onAutoSnoozeRef = useRef(onAutoSnooze);
  onAutoSnoozeRef.current = onAutoSnooze;

  useEffect(() => {
    if (!alert) {
      cancelVibration();
      return;
    }
    setNowMs(Date.now());

    // Only vibrate ONCE per new alert ID, and ONLY if NOT running in Android native APK
    // (Android native APK already uses hardware Vibrator on STREAM_ALARM channel)
    const isAndroidNative =
      typeof window !== 'undefined' &&
      Boolean((window as Window & { DayRhythmNative?: unknown }).DayRhythmNative);
    const isMobileUa =
      typeof navigator !== 'undefined' &&
      /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);

    if (!isAndroidNative && !isMobileUa && lastSoundAlertIdRef.current !== alert.id) {
      lastSoundAlertIdRef.current = alert.id;
      if (!alert.id.startsWith('charge_') && !hasPlayedAlertId(alert.id)) {
        unlockAudioContext();
        playTaskSignature(alert.category, {
          bypassSanctuary: true,
          repeatCount: alert.isContinuous ? 'continuous' : alert.repeatCount ?? 1,
          ringPauseSeconds: alert.ringPauseSeconds,
          soundKey: alert.soundKey,
          alertId: alert.id,
          family: alert.soundFamily ?? alert.fusion?.soundFamily,
        });
      }
    }

    if (allowVibration && !isAndroidNative && lastVibratedAlertIdRef.current !== alert.id) {
      lastVibratedAlertIdRef.current = alert.id;
      vibratePattern([0, 180, 90, 260, 90, 180]);
    }

    const id = window.setInterval(() => {
      const t = Date.now();
      setNowMs(t);
      if (alert.id.startsWith('charge_') && t - alert.createdAtMs >= alert.durationMs) {
        onDismissRef.current();
      }
    }, 1000);

    return () => {
      window.clearInterval(id);
      cancelVibration();
    };
  }, [alert?.id, alert?.createdAtMs, alert?.durationMs, alert?.isContinuous]);

  if (!alert) return null;

  const elapsedMs = Math.max(0, nowMs - alert.createdAtMs);
  const remainingSec = Math.max(0, Math.ceil((alert.durationMs - elapsedMs) / 1000));
  const progressPct = alert.isContinuous
    ? 100
    : Math.max(0, Math.min(100, ((alert.durationMs - elapsedMs) / alert.durationMs) * 100));
  const remFormatted = `${String(Math.floor(remainingSec / 60)).padStart(2, '0')}:${String(remainingSec % 60).padStart(2, '0')}`;

  const isWater = alert.category === 'water' || Boolean(alert.isHydration);
  const fusion = alert.fusion;
  // "تم": exact occurrenceKey + (fused) habit completion go through ONE atomic commit: local → cloud → close.
  const handleDone = () =>
    onDismiss({
      occurrenceKey: alert.occurrenceKey,
      completeLocal: fusion
        ? () => window.dispatchEvent(new CustomEvent('dayrhythm:habit-complete-today', { detail: { habitId: fusion.habitId } }))
        : undefined,
    });

  const confirmActions: AlertCardAction[] = [];
  if (isWater && onConfirmWater) {
    confirmActions.push({ key: 'water', label: 'شربت فعلاً', icon: <Droplets strokeWidth={1.75} className="h-4 w-4" />, className: 'bg-sky-400 text-black hover:bg-sky-300', onClick: onConfirmWater });
  }
  if (alert.medicationId && onConfirmMedication) {
    confirmActions.push({ key: 'med', label: 'أخذت الجرعة', icon: <Pill strokeWidth={1.75} className="h-4 w-4" />, className: 'bg-rose-400 text-black hover:bg-rose-300', onClick: () => onConfirmMedication(alert.medicationId!, alert.medicationDoseTime24) });
  }
  if (alert.taskId && alert.taskListId && onCompleteTask) {
    confirmActions.push({ key: 'task', label: 'أنجزت المهمة', icon: <Check strokeWidth={1.75} className="h-4 w-4" />, className: 'bg-emerald-400 text-black hover:bg-emerald-300', onClick: () => onCompleteTask(alert.taskId!, alert.taskListId!) });
  }

  return (
    <div
      className={[
        'fixed z-50',
        'top-[calc(0.75rem+env(safe-area-inset-top))] inset-x-3',
        'md:top-auto md:inset-x-auto md:bottom-5 md:end-5 md:w-[392px]',
      ].join(' ')}
    >
      <AlertCard
        data={{
          emoji: alert.emoji,
          title: alert.title,
          description: alert.description,
          sourceLabel: alert.sourceLabel,
          time12h: alert.time12h,
          isWater,
          isMedication: alert.category === 'medication',
          isContinuous: alert.isContinuous,
          fusion,
        }}
        progressPct={progressPct}
        countdownText={remFormatted}
        queuedCount={alert.queuedCount}
        snoozeMinutes={snoozeMin}
        confirmActions={confirmActions}
        onSnooze={onSnoozeAlert ? () => onSnoozeAlert(alert, snoozeMin) : undefined}
        onDone={handleDone}
        onClose={() => onDismiss({ occurrenceKey: alert.occurrenceKey })}
        renderEmoji={(emoji, size) => <FluentEmoji emoji={emoji} size={size} />}
      />
    </div>
  );
};
