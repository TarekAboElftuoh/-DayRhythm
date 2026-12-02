import React, { useEffect, useRef, useState } from 'react';
import { Bell, BellOff, Check, Clock, Droplets, Pill, X } from 'lucide-react';
import { hasPlayedAlertId, playTaskSignature, unlockAudioContext } from '../engines/audioEngine';
import { SoundRepeatSetting, TaskSoundCategory } from '../types/dayrhythm';
import { FluentEmoji } from './FluentEmoji';
import { cancelVibration, vibratePattern } from '../services/hapticBridge';
import type { SunHabitFusionPayload } from '../engines/rhythm/sunHabitFusion';
import { FusedCardBackdrop, FusedEmojiPair } from './FusedCardBackdrop';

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
  onDismiss: () => void;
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
          repeatCount: alert.isContinuous ? 'continuous' : 1,
          alertId: alert.id,
          family: alert.fusion?.soundFamily,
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
  const remMin = Math.floor(remainingSec / 60);
  const remSec = remainingSec % 60;
  const remFormatted = `${String(remMin).padStart(2, '0')}:${String(remSec).padStart(2, '0')}`;

  const isWater = alert.category === 'water' || Boolean(alert.isHydration);

  const accentBorder =
    isWater
      ? 'border-sky-400/75'
      : alert.category === 'medication'
        ? 'border-rose-400/75'
        : 'border-[#7FFFD4]/80';

  const barColor =
    isWater
      ? 'bg-sky-400'
      : alert.category === 'medication'
        ? 'bg-rose-400'
        : 'bg-[var(--dr-aqua)]';

  const canSnooze = Boolean(onSnoozeAlert);
  const fusion = alert.fusion;
  const fusedDescription = fusion?.fusedDescriptionAr || alert.description;
  // "تم" on a fused alert completes the habit for today and dismisses the sun alert in one tap.
  const handleDone = () => {
    if (fusion) window.dispatchEvent(new CustomEvent('dayrhythm:habit-complete-today', { detail: { habitId: fusion.habitId } }));
    onDismiss();
  };

  return (
    <div
      role="alert"
      aria-live="assertive"
      className={[
        'fixed z-50 transition-all',
        'top-[calc(0.75rem+env(safe-area-inset-top))] inset-x-3',
        'md:top-auto md:inset-x-auto md:bottom-5 md:end-5 md:w-[392px]',
        'relative rounded-2xl border bg-[#070B10]/96 overflow-hidden',
        accentBorder,
      ].join(' ')}
    >
      {fusion && <FusedCardBackdrop primaryHex={fusion.primaryColorHex} secondaryHex={fusion.secondaryColorHex} />}
      {/* Animated countdown progress bar */}
      <div className="relative h-1 w-full bg-white/10">
        <div
          className={`h-full transition-all duration-1000 ${barColor}`}
          style={{ width: `${progressPct}%` }}
        />
      </div>

      <div className="relative p-4 space-y-3">
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            {fusion ? (
              <FusedEmojiPair
                habitEmoji={<FluentEmoji emoji={alert.emoji} size={24} />}
                sunEmoji={<FluentEmoji emoji={fusion.secondaryEmoji} size={24} />}
                primaryHex={fusion.primaryColorHex}
                secondaryHex={fusion.secondaryColorHex}
              />
            ) : (
              <div className="w-11 h-11 rounded-xl bg-white/[0.06] border border-white/15 flex items-center justify-center text-xl shrink-0">
                <FluentEmoji emoji={alert.emoji} size={28} />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className={`inline-flex items-center gap-1 font-bold ${isWater ? 'text-sky-300' : 'text-[var(--dr-aqua)]'}`}>
                  {isWater ? <Droplets strokeWidth={1.75} className="w-4 h-4" /> : <Bell strokeWidth={1.75} className="w-4 h-4" />}
                  <span>{alert.sourceLabel}</span>
                </span>
                <span className="text-zinc-500">·</span>
                <span className="font-mono-tabular text-zinc-200 font-semibold">{alert.time12h}</span>
                {!alert.isContinuous && (
                  <>
                    <span className="text-zinc-500">·</span>
                    <span className="font-mono-tabular text-zinc-400">
                      {remFormatted}
                    </span>
                  </>
                )}
                {typeof alert.queuedCount === 'number' && alert.queuedCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-[#7FFFD4]/15 border border-[#7FFFD4]/35 text-[var(--dr-aqua)] font-bold text-xs">
                    +{alert.queuedCount} في الانتظار
                  </span>
                )}
              </div>
              <p className="text-sm font-bold text-white leading-snug mt-1 break-words">
                {alert.title}
              </p>
              {fusedDescription && (
                <p
                  className={`mt-1.5 rounded-xl border border-white/[0.07] px-2.5 py-2 text-xs leading-relaxed whitespace-pre-line break-words ${
                    fusion ? 'bg-black/40 text-zinc-200' : 'bg-white/[0.03] text-zinc-300'
                  }`}
                >
                  {fusedDescription}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onDismiss}
            className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] p-1.5 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer shrink-0 flex items-center justify-center"
            aria-label="إغلاق التنبيه"
            title="إغلاق وإيقاف الصوت على أجهزتك"
          >
            <X strokeWidth={1.75} className="w-4 h-4" />
          </button>
        </div>

        <div className="relative flex flex-wrap items-center justify-end gap-2">
          {isWater && onConfirmWater && (
            <button
              type="button"
              onClick={onConfirmWater}
              className="flex-1 sm:flex-none min-h-[46px] sm:min-h-[40px] px-3.5 py-2 rounded-xl bg-sky-400 text-black text-xs font-bold hover:bg-sky-300 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Droplets strokeWidth={1.75} className="w-4 h-4" />
              <span>شربت فعلاً</span>
            </button>
          )}

          {alert.medicationId && onConfirmMedication && (
            <button
              type="button"
              onClick={() => onConfirmMedication(alert.medicationId!, alert.medicationDoseTime24)}
              className="flex-1 sm:flex-none min-h-[46px] sm:min-h-[40px] px-3.5 py-2 rounded-xl bg-rose-400 text-black text-xs font-bold hover:bg-rose-300 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Pill strokeWidth={1.75} className="w-4 h-4" />
              <span>أخذت الجرعة</span>
            </button>
          )}

          {alert.taskId && alert.taskListId && onCompleteTask && (
            <button
              type="button"
              onClick={() => onCompleteTask(alert.taskId!, alert.taskListId!)}
              className="flex-1 sm:flex-none min-h-[46px] sm:min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-400 text-black text-xs font-bold hover:bg-emerald-300 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Check strokeWidth={1.75} className="w-4 h-4" />
              <span>أنجزت المهمة</span>
            </button>
          )}

          {canSnooze && (
            <button
              type="button"
              onClick={() => onSnoozeAlert?.(alert, snoozeMin)}
              className="min-h-[46px] sm:min-h-[40px] px-3 py-2 rounded-xl border border-[#7FFFD4]/45 bg-[#7FFFD4]/12 text-[var(--dr-aqua)] hover:bg-[#7FFFD4]/22 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors"
              title={`تأجيل التنبيه وإعادة التذكير بعد ${snoozeMin} دقيقة`}
            >
              <Clock strokeWidth={1.75} className="w-4 h-4" />
              <span>تأجيل {snoozeMin} د</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleDone}
            className={`min-h-[46px] sm:min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              alert.isContinuous
                ? 'bg-[var(--dr-aqua)] text-black hover:bg-[var(--dr-aqua-strong)]'
                : 'border border-white/15 bg-white/[0.06] text-zinc-100 hover:bg-white/15'
            }`}
          >
            {alert.isContinuous ? (
              <>
                <BellOff strokeWidth={1.75} className="w-4 h-4" />
                <span>تم</span>
              </>
            ) : (
              <span>تم</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
