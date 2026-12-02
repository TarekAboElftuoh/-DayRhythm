import type React from 'react';
import type { User } from 'firebase/auth';
import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';
import type { DeletedWorkspaceSnapshot, LifeProfile, SoundRepeatSetting, TaskSoundCategory } from '../types/dayrhythm';
import { playTaskSignature } from '../engines/audioEngine';
import { broadcastAlertTrigger, registerActiveAlarm } from '../services/cloudStateService';
import { resolveFluentEmoji } from '../utils/fluentEmojiResolver';
import { loadCapsulePrefs } from '../components/pip/types';
import { resolveSoundFamily } from '../engines/audio/soundRegistry';

export interface PresentAlertParams {
  item: PersistentAlertItem;
  repeatCount: SoundRepeatSetting;
  isRemoteSignal?: boolean;
  bypassSanctuary?: boolean;
  lifeProfile: LifeProfile;
  firebaseUser: User | null;
  authUser: User | null;
  effectiveUid: string;
  clientIdRef: React.MutableRefObject<string>;
  setActiveAudioAlert: React.Dispatch<
    React.SetStateAction<{ id: string; title: string; category: TaskSoundCategory; isContinuous?: boolean } | null>
  >;
  setPersistentAlert: React.Dispatch<React.SetStateAction<PersistentAlertItem | null>>;
  emitCrossDeviceSync: (
    scope: 'alarm_dismiss' | 'alarm_trigger' | 'all' | 'calendar' | 'clear_notifications' | 'schedule_blocks' | 'settings_patch' | 'tasks',
    action: string,
    undoSnapshotPayload?: DeletedWorkspaceSnapshot,
    extra?: Record<string, unknown>
  ) => void;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
}

export function presentAudioAlert(p: PresentAlertParams): void {
  const { item: rawItem, repeatCount, lifeProfile, firebaseUser, clientIdRef } = p;
  const { canonical: mappedEmoji } = resolveFluentEmoji(rawItem.emoji);
  const item = { ...rawItem, emoji: mappedEmoji || rawItem.emoji };
  const androidNative = (
    window as Window & {
      DayRhythmNative?: {
        triggerNativeAlarm?: (title: string, body: string, kind: string, continuous: boolean, snoozeMinutes: number) => void;
        triggerNativeAlarmEx?: (payloadJson: string) => void;
        setRingPrefs?: (kind: string, repeats: number, gapSec: number) => void;
      };
    }
  ).DayRhythmNative;
  const isAndroidNative = Boolean(androidNative);
  const wv = (window as Window & { chrome?: { webview?: { postMessage?: (msg: string) => void } } }).chrome?.webview;
  const isNativeWin = Boolean(wv?.postMessage);
  const isContinuous = repeatCount === 'continuous';
  const ringPauseSeconds = lifeProfile.ringPauseSeconds ?? 2;
  const rawCapsuleSoundKey = loadCapsulePrefs().soundKey;
  // Focus completion keeps its own sound; a capsule soundKey only applies if it is explicitly 'none' (muted).
  const capsuleSoundKey = item.category === 'pomodoro' && rawCapsuleSoundKey !== 'none' ? undefined : rawCapsuleSoundKey;
  // Fused sun-habit alert always uses the sun session's family (sunrise / noon_sun / sunset), unless muted.
  const soundFamily =
    item.fusion && capsuleSoundKey !== 'none'
      ? item.fusion.soundFamily
      : resolveSoundFamily({ kind: item.category, emoji: item.emoji, soundKey: capsuleSoundKey });
  const playRes = !isAndroidNative
    ? playTaskSignature(item.category, {
        bypassSanctuary: p.bypassSanctuary, repeatCount, alertId: item.id, ringPauseSeconds,
        soundKey: capsuleSoundKey, family: soundFamily,
      })
    : { playedAudio: false, vibrated: false, isContinuous };
  const defaultSnooze =
    lifeProfile.defaultSnoozeMinutes === 10 || lifeProfile.defaultSnoozeMinutes === 15 ? lifeProfile.defaultSnoozeMinutes : 5;

  const alertSound = { ringPauseSeconds, soundKey: capsuleSoundKey, soundFamily };

  p.setActiveAudioAlert({
    id: item.id,
    title: item.emoji,
    category: item.category,
    isContinuous: Boolean(playRes.isContinuous || isContinuous),
  });

  if (firebaseUser?.uid && !firebaseUser.isAnonymous) {
    void registerActiveAlarm(firebaseUser.uid, {
      id: item.id,
      title: item.title,
      body: item.description || '',
      category: item.category,
      originClientId: clientIdRef.current,
      medicationId: item.medicationId,
      doseTime24: item.medicationDoseTime24,
      taskId: item.taskId,
      taskListId: item.taskListId,
    });
  }

  // Unified AlertCard everywhere (web, Android WebView incl. screen-on); Windows renders it in its own WebView2 form.
  if (!isNativeWin) p.setPersistentAlert({ ...item, ...alertSound, isContinuous: Boolean(playRes.isContinuous || isContinuous) });

  try {
    // Honor configured ring count (0 = continuous) + gap on the native Android alarm path.
    androidNative?.setRingPrefs?.(
      item.category,
      repeatCount === 'continuous' ? 0 : Number(repeatCount) || 1,
      Math.min(6, Math.max(1, ringPauseSeconds))
    );
  } catch { /* ignore */ }

  try {
    const nativeTitle = `${item.emoji} ${item.title}`;
    const nativeBody = item.description ? `${item.description}\n${item.sourceLabel} · ${item.time12h}` : `${item.sourceLabel} · ${item.time12h}`;
    const nativeContinuous = item.category === 'water' ? isContinuous : Boolean(playRes.isContinuous || isContinuous);
    if (androidNative?.triggerNativeAlarmEx) {
      // Full payload so native "تم" completes the exact habit/med and dismisses the exact occurrenceKey.
      androidNative.triggerNativeAlarmEx(JSON.stringify({
        title: nativeTitle,
        body: nativeBody,
        kind: item.category,
        continuous: nativeContinuous,
        snoozeMinutes: defaultSnooze,
        alarmId: item.occurrenceKey || item.id,
        medicationId: item.medicationId || '',
        doseTime24: item.medicationDoseTime24 || '',
        occurrenceKey: item.occurrenceKey || '',
        ...(item.fusion
          ? {
              habitId: item.fusion.habitId,
              secondaryEmoji: item.fusion.secondaryEmoji,
              primaryColorHex: item.fusion.primaryColorHex,
              secondaryColorHex: item.fusion.secondaryColorHex,
              fusedDescriptionAr: item.fusion.fusedDescriptionAr,
              soundFamily: item.fusion.soundFamily,
            }
          : {}),
      }));
    } else {
      androidNative?.triggerNativeAlarm?.(nativeTitle, nativeBody, item.category, nativeContinuous, defaultSnooze);
    }
  } catch { /* ignore */ }

  try {
    wv?.postMessage?.(JSON.stringify({
      type: 'native-alert',
      id: item.id,
      occurrenceKey: item.occurrenceKey || '',
      emoji: item.emoji,
      title: item.title,
      description: item.description || '',
      sourceLabel: item.sourceLabel,
      time12h: item.time12h,
      category: item.category,
      isHydration: item.category === 'water',
      isMedication: item.category === 'medication',
      medicationId: item.medicationId || '',
      medicationDoseTime24: item.medicationDoseTime24 || '',
      isContinuous: Boolean(playRes.isContinuous || isContinuous),
      cupSizeMl: lifeProfile.cupSizeMl,
      durationSeconds: Math.round(item.durationMs / 1000),
      snoozeMinutes: defaultSnooze,
      ...(item.fusion
        ? {
            secondaryEmoji: item.fusion.secondaryEmoji,
            primaryColorHex: item.fusion.primaryColorHex,
            secondaryColorHex: item.fusion.secondaryColorHex,
            fusedDescriptionAr: item.fusion.fusedDescriptionAr,
            habitId: item.fusion.habitId,
          }
        : {}),
    }));
  } catch { /* ignore */ }

  if (!p.isRemoteSignal) {
    p.emitCrossDeviceSync('alarm_trigger', p.bypassSanctuary ? 'test_ring' : 'trigger', undefined, {
      title: item.title,
      body: item.description || '',
      kind: item.category,
      privacyEmoji: item.emoji,
      sourceLabel: item.sourceLabel,
      snoozeMinutes: defaultSnooze,
      alertId: item.id,
      blockId: item.blockId,
      occurrenceKey: item.occurrenceKey,
      bypassSanctuary: Boolean(p.bypassSanctuary),
    });
    if (p.effectiveUid) {
      void broadcastAlertTrigger(p.effectiveUid, clientIdRef.current, {
        alertId: item.id,
        title: item.title,
        body: item.description || '',
        kind: item.category,
        snoozeMinutes: defaultSnooze,
        blockId: item.blockId,
        occurrenceKey: item.occurrenceKey,
        startedAtMs: Date.now(),
      });
    }
  }
}
