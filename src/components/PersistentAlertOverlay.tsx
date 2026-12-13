import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m } from 'framer-motion';
import { Droplets, Pill } from 'lucide-react';
import { hasPlayedAlertId, playTaskSignature, unlockAudioContext } from '../engines/audioEngine';
import { SoundRepeatSetting, TaskSoundCategory } from '../types/dayrhythm';
import { getAndroidBridge, type NativeMedicationSafetyFields } from '../services/nativeBridgeTypes';
import type { SoundFamily } from '../engines/audio/soundRegistry';
import { cancelVibration, vibratePattern } from '../services/hapticBridge';
import { AlertCard } from './AlertCard';
import { useAlertSpace } from '../hooks/useAlertSpace';
import { shouldAutoSnooze, type SoundRule } from '../app/alertAudioPolicy';
import { classifyAlertRole } from '../app/silencePolicy';
import { isAdhanAlert } from './alertCardParts';
import { parseDayTaskAlarmId } from '../engines/rhythm/dayTaskTimeline';

export interface PersistentAlertItem extends NativeMedicationSafetyFields {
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
  soundRule?: SoundRule;
  /** Manual test ring: never auto-snoozed. */
  isTest?: boolean;
  queuedCount?: number;
  isHydration?: boolean;
  isWakeElectrolyte?: boolean;
  medicationId?: string;
  medicationDoseTime24?: string;
  taskId?: string;
  taskListId?: string;
  blockId?: string;
  dayTaskId?: string;
  habitId?: string;
  occurrenceKey?: string;
}

interface PersistentAlertOverlayProps {
  alert: PersistentAlertItem | null;
  defaultSnoozeMinutes?: number;
  allowVibration?: boolean;
  onDismiss: (opts?: { occurrenceKey?: string; done?: boolean }) => void;
  onAutoSnooze?: (alert: PersistentAlertItem, minutes: number) => void;
  onSnoozeAlert?: (alert: PersistentAlertItem, minutes: number) => void;
}

export const PersistentAlertOverlay: React.FC<PersistentAlertOverlayProps> = ({
  alert,
  defaultSnoozeMinutes = 5,
  allowVibration = true,
  onDismiss,
  onAutoSnooze,
  onSnoozeAlert,
}) => {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const snoozeMin = defaultSnoozeMinutes === 10 || defaultSnoozeMinutes === 15 ? defaultSnoozeMinutes : 5;
  const alertKey = alert?.occurrenceKey ?? alert?.blockId ?? alert?.id;
  const isAdhan = Boolean(alert && (isAdhanAlert(alert) || classifyAlertRole(alertKey, alert.category) === 'prayer'));
  const lastVibratedAlertIdRef = useRef<string | null>(null);
  const lastSoundAlertIdRef = useRef<string | null>(null);
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;
  const onAutoSnoozeRef = useRef(onAutoSnooze);
  onAutoSnoozeRef.current = onAutoSnooze;
  const autoSnoozedRef = useRef<string | null>(null);
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  useAlertSpace(host);

  useEffect(() => {
    if (!alert) {
      cancelVibration();
      return;
    }
    setNowMs(Date.now());

    // Only vibrate ONCE per new alert ID, and ONLY if NOT running in Android native APK
    // (Android native APK already uses hardware Vibrator on STREAM_ALARM channel)
    const isAndroidNative = Boolean(getAndroidBridge());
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
          family: alert.soundFamily,
        });
      }
    }

    if (allowVibration && !isAndroidNative && lastVibratedAlertIdRef.current !== alert.id) {
      lastVibratedAlertIdRef.current = alert.id;
      vibratePattern([0, 180, 90, 260, 90, 180]);
    }

    // Keep deadlines running even when the document is hidden.
    const tick = () => {
      const t = Date.now();
      setNowMs(t);
      if (alert.id.startsWith('charge_') && t - alert.createdAtMs >= alert.durationMs) {
        onDismissRef.current();
        return;
      }
      const shownKey = `${alert.id}:${alert.createdAtMs}`;
      if (!isAdhan && autoSnoozedRef.current !== shownKey && onAutoSnoozeRef.current && shouldAutoSnooze(alert, t, isAndroidNative)) {
        autoSnoozedRef.current = shownKey;
        onAutoSnoozeRef.current(alert, snoozeMin);
        return;
      }
      id = window.setTimeout(tick, 1000);
    };
    let id = window.setTimeout(tick, 1000);

    return () => {
      window.clearTimeout(id);
      cancelVibration();
    };
  }, [alert?.id, alert?.createdAtMs, alert?.durationMs, alert?.isContinuous, isAdhan, snoozeMin, allowVibration]);

  const elapsedMs = alert ? Math.max(0, nowMs - alert.createdAtMs) : 0;
  const remainingSec = alert ? Math.max(0, Math.ceil((alert.durationMs - elapsedMs) / 1000)) : 0;
  const progressPct = !alert
    ? 0
    : alert.isContinuous
      ? 100
      : Math.max(0, Math.min(100, ((alert.durationMs - elapsedMs) / alert.durationMs) * 100));
  const remFormatted = `${String(Math.floor(remainingSec / 60)).padStart(2, '0')}:${String(remainingSec % 60).padStart(2, '0')}`;

  const isWater = Boolean(alert && (alert.category === 'water' || alert.isHydration));
  const isWakeElectrolyte = Boolean(alert?.isWakeElectrolyte);
  // "تم" completes the underlying item; X only closes. Both carry the exact occurrenceKey.
  const handleDone = () => {
    if (alert) onDismiss({ occurrenceKey: alert.occurrenceKey, done: true });
  };

  // One completion button, named after what it completes.
  const done = isWater
    ? isWakeElectrolyte
      ? { label: 'شربت الماء', icon: <Droplets strokeWidth={1.75} className="h-4 w-4" />, className: 'bg-[#FBBF24] text-on-accent sun:text-ink' }
      : { label: 'شربت كوبًا من الماء', icon: <Droplets strokeWidth={1.75} className="h-4 w-4" />, className: 'bg-[#38BDF8] text-on-accent sun:text-ink' }
    : alert?.medicationId
      ? { label: 'تناولت الجرعة', icon: <Pill strokeWidth={1.75} className="h-4 w-4" />, className: 'bg-[#FB7185] text-on-accent sun:text-ink' }
      : alert?.taskId && alert.taskListId
        ? { label: 'أنجزت المهمة', className: 'bg-[#34D399] text-on-accent sun:text-ink' }
        : null;

  const canComplete = !isAdhan && Boolean(done || (alert && !alert.isTest && (
    alert.habitId || alert.blockId || alert.dayTaskId || parseDayTaskAlarmId(alert.occurrenceKey)
  )));

  if (typeof document === 'undefined') return null;
  return createPortal(
    <div
      ref={setHost}
      className={[
        'fixed z-[310] grid pointer-events-none inset-x-7 bottom-[calc(4.75rem+env(safe-area-inset-bottom))]',
        'transition-[translate] duration-200 ease-out motion-reduce:transition-none max-md:[body:has([aria-modal=true])_&]:translate-y-16',
        'md:inset-x-auto md:bottom-5 md:end-5 md:w-[392px]',
      ].join(' ')}
    >
      <AnimatePresence>
        {alert && (
          <m.div
            key={alert.id}
            initial={{ opacity: 0, y: 10, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.97 }}
            transition={{ duration: 0.19, ease: 'easeOut' }}
            className="col-start-1 row-start-1 self-end min-w-0 pointer-events-auto overflow-y-auto overscroll-contain max-h-[calc(100dvh-5.75rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] md:max-h-[calc(100dvh-2rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))]"
          >
            <AlertCard
              data={{
                title: alert.title,
                emoji: alert.emoji,
                description: alert.description,
                sourceLabel: alert.sourceLabel,
                time12h: alert.time12h,
                isAdhan,
                isWater,
                isWakeElectrolyte,
                isMedication: alert.category === 'medication',
                isContinuous: alert.isContinuous,
              }}
              progressPct={progressPct}
              countdownText={remFormatted}
              queuedCount={alert.queuedCount}
              snoozeMinutes={snoozeMin}
              doneLabel={canComplete ? (done?.label ?? 'تم') : 'إيقاف التنبيه'}
              doneIcon={canComplete ? done?.icon : undefined}
              doneClassName={canComplete ? done?.className : undefined}
              onSnooze={!isAdhan && onSnoozeAlert ? () => onSnoozeAlert(alert, snoozeMin) : undefined}
              onDone={canComplete ? handleDone : () => onDismiss({ occurrenceKey: alert.occurrenceKey })}
              onClose={canComplete ? () => onDismiss({ occurrenceKey: alert.occurrenceKey }) : undefined}
            />
          </m.div>
        )}
      </AnimatePresence>
    </div>,
    document.body,
  );
};
