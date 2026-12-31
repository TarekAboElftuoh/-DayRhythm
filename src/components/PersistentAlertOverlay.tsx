import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
import { BellOff, Check, Droplets, Pill } from 'lucide-react';
import { hasPlayedAlertId, playTaskSignature, unlockAudioContext } from '../engines/audioEngine';
import { SoundRepeatSetting, TaskSoundCategory } from '../types/dayrhythm';
import { getAndroidBridge, type NativeMedicationSafetyFields } from '../services/nativeBridgeTypes';
import type { SoundFamily } from '../engines/audio/soundRegistry';
import { cancelVibration, vibratePattern } from '../services/hapticBridge';
import { slide } from './ui/modalMotion';
import { AlertCard } from './AlertCard';
import { useAlertSpace } from '../hooks/useAlertSpace';
import { shouldAutoSnooze, type SoundRule } from '../app/alertAudioPolicy';
import { classifyAlertRole } from '../app/silencePolicy';
import { isAdhanAlert } from './alertCardParts';
import { resolveAlertPrimaryAction, type AlertPrimaryIconKind } from './mobileAlertModel';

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

function primaryIconFor(kind: AlertPrimaryIconKind): React.ReactNode {
  if (kind === 'water') return <Droplets strokeWidth={1.75} className="h-4 w-4 shrink-0" aria-hidden="true" />;
  if (kind === 'med') return <Pill strokeWidth={1.75} className="h-4 w-4 shrink-0" aria-hidden="true" />;
  if (kind === 'stop') return <BellOff strokeWidth={1.75} className="h-4 w-4 shrink-0" aria-hidden="true" />;
  return <Check strokeWidth={2} className="h-4 w-4 shrink-0" aria-hidden="true" />;
}

export const PersistentAlertOverlay: React.FC<PersistentAlertOverlayProps> = ({
  alert,
  defaultSnoozeMinutes = 5,
  allowVibration = true,
  onDismiss,
  onAutoSnooze,
  onSnoozeAlert,
}) => {
  const prefersReduced = useReducedMotion();
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const snoozeMin = defaultSnoozeMinutes === 10 || defaultSnoozeMinutes === 15 ? defaultSnoozeMinutes : 5;
  const instanceKey = alert ? `${alert.id}:${alert.createdAtMs}` : '';
  const alertKey = alert?.occurrenceKey ?? alert?.blockId ?? alert?.id;
  const isAdhan = Boolean(alert && (isAdhanAlert(alert) || classifyAlertRole(alertKey, alert.category) === 'prayer'));

  const lastVibratedAlertIdRef = useRef<string | null>(null);
  const lastSoundAlertIdRef = useRef<string | null>(null);
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;
  const onAutoSnoozeRef = useRef(onAutoSnooze);
  onAutoSnoozeRef.current = onAutoSnooze;
  const autoSnoozedRef = useRef<string | null>(null);

  // Single-fire latch per displayed alert instance: blocks double-taps & taps during exit animation.
  const actedKeyRef = useRef<string | null>(null);
  const [actedKey, setActedKey] = useState<string | null>(null);
  const isActing = Boolean(instanceKey && actedKey === instanceKey);

  const [host, setHost] = useState<HTMLDivElement | null>(null);
  useAlertSpace(host);

  useEffect(() => {
    if (!alert) {
      cancelVibration();
      return;
    }
    setNowMs(Date.now());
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

    const tick = () => {
      const t = Date.now();
      setNowMs(t);
      if (alert.id.startsWith('charge_') && t - alert.createdAtMs >= alert.durationMs) {
        onDismissRef.current();
        return;
      }
      const shownKey = `${alert.id}:${alert.createdAtMs}`;
      if (!isAdhan && autoSnoozedRef.current !== shownKey && actedKeyRef.current !== shownKey
        && onAutoSnoozeRef.current && shouldAutoSnooze(alert, t, isAndroidNative)) {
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

  const claimSingleAction = (run: () => void) => {
    if (!alert || !instanceKey || actedKeyRef.current === instanceKey) return;
    actedKeyRef.current = instanceKey;
    setActedKey(instanceKey);
    run();
  };

  const elapsedMs = alert ? Math.max(0, nowMs - alert.createdAtMs) : 0;
  const remainingSec = alert ? Math.max(0, Math.ceil((alert.durationMs - elapsedMs) / 1000)) : 0;
  const progressPct = !alert
    ? 0
    : alert.isContinuous
      ? 100
      : Math.max(0, Math.min(100, ((alert.durationMs - elapsedMs) / Math.max(1, alert.durationMs)) * 100));
  const remFormatted = `${String(Math.floor(remainingSec / 60)).padStart(2, '0')}:${String(remainingSec % 60).padStart(2, '0')}`;
  const isWater = Boolean(alert && (alert.category === 'water' || alert.isHydration));
  const primary = resolveAlertPrimaryAction(alert, isAdhan);

  const motionProps = prefersReduced
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.14 } }
    : {
        initial: { opacity: 0, transform: slide(14, 0.98) },
        animate: { opacity: 1, transform: slide(0) },
        exit: { opacity: 0, transform: slide(10, 0.98) },
        transition: { duration: 0.22, ease: [0.22, 1, 0.36, 1] as const },
      };

  if (typeof document === 'undefined') return null;
  return createPortal(
    <div
      ref={setHost}
      className={[
        'fixed z-[310] grid pointer-events-none inset-x-[28px] bottom-[calc(4.75rem+env(safe-area-inset-bottom))]',
        // Slides down beside an open sheet by `translate`: moving `bottom` shifted layout on every frame.
        'transition-[translate] duration-200 ease-out motion-reduce:transition-none',
        'max-md:[body:has([aria-modal=true])_&]:translate-y-[calc(4.75rem+env(safe-area-inset-bottom)-max(1rem,env(safe-area-inset-bottom)))]',
        'md:inset-x-auto md:bottom-5 md:end-5 md:w-[392px]',
      ].join(' ')}
    >
      <AnimatePresence mode="wait">
        {alert && (
          <m.div
            key={instanceKey}
            {...motionProps}
            className={[
              'col-start-1 row-start-1 self-end min-w-0 overflow-y-auto overscroll-contain',
              isActing ? 'pointer-events-none' : 'pointer-events-auto',
              'max-h-[calc(100dvh-5.75rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))]',
              'md:max-h-[calc(100dvh-2rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))]',
            ].join(' ')}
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
                isWakeElectrolyte: Boolean(alert.isWakeElectrolyte),
                isMedication: alert.category === 'medication',
                isContinuous: alert.isContinuous,
              }}
              progressPct={progressPct}
              countdownText={remFormatted}
              queuedCount={alert.queuedCount}
              snoozeMinutes={snoozeMin}
              doneLabel={primary.label}
              doneIcon={primaryIconFor(primary.iconKind)}
              disabled={isActing}
              onSnooze={!isAdhan && onSnoozeAlert ? () => claimSingleAction(() => onSnoozeAlert(alert, snoozeMin)) : undefined}
              onDone={() => claimSingleAction(() => onDismiss({ occurrenceKey: alert.occurrenceKey, done: primary.canComplete || undefined }))}
              onClose={() => claimSingleAction(() => onDismiss({ occurrenceKey: alert.occurrenceKey }))}
            />
          </m.div>
        )}
      </AnimatePresence>
    </div>,
    document.body,
  );
};
