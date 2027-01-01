import type React from 'react';
import type { User } from 'firebase/auth';
import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';
import type { ActiveSanctuaryState, DeletedWorkspaceSnapshot, LifeProfile, SoundRepeatSetting, TaskSoundCategory } from '../types/dayrhythm';
import { playTaskSignature } from '../engines/audioEngine';
import { getAndroidBridge, getWindowsWebView } from '../services/nativeBridgeTypes';
import { broadcastAlertTrigger } from '../services/cloudState/alertSessions';
import { registerActiveAlarm } from '../services/cloudState/alarms';
import { resolveFluentEmoji } from '../utils/fluentEmojiResolver';
import { loadCapsulePrefs } from '../components/pip/types';
import { resolveSoundFamily } from '../engines/audio/soundRegistry';
import { isAlertSoundMuted, nativeRingKind } from './alertAudioPolicy';
import { dedupeAlertBody, labelRepeatsTitle } from '../components/alertNameDedupe';
import { getActiveNativeTheme } from './bridgePayloads';
import { parseDayTaskAlarmId } from '../engines/rhythm/dayTaskTimeline';

export interface PresentAlertParams {
  item: PersistentAlertItem;
  sanctuary: ActiveSanctuaryState;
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
  const androidNative = getAndroidBridge();
  const isAndroidNative = Boolean(androidNative);
  const wv = getWindowsWebView();
  const isNativeWin = Boolean(wv?.postMessage);
  const isContinuous = repeatCount === 'continuous';
  const ringPauseSeconds = lifeProfile.ringPauseSeconds ?? 2;
  const nativeKind = nativeRingKind(item);
  // Silent = capsule set to silent, or quiet/prayer rules. Carried on the item so a replay stays muted.
  const ruleMuted = isAlertSoundMuted(item, p.sanctuary);
  // ruleMuted travels to other devices; the capsule's own silent setting stays on this one.
  const soundKey = loadCapsulePrefs().soundKey === 'none' || ruleMuted ? 'none' : undefined;
  // The caller's / key's family first, then kind and emoji.
  const soundFamily = item.soundFamily ?? resolveSoundFamily({ kind: item.category, emoji: item.emoji });
  const playRes = !isAndroidNative
    ? playTaskSignature(item.category, {
        bypassSanctuary: p.bypassSanctuary, repeatCount, alertId: item.id, ringPauseSeconds,
        soundKey, family: soundFamily,
      })
    : { playedAudio: false, vibrated: false, isContinuous };
  const defaultSnooze =
    lifeProfile.defaultSnoozeMinutes === 10 || lifeProfile.defaultSnoozeMinutes === 15 ? lifeProfile.defaultSnoozeMinutes : 5;

  const alertSound = { ringPauseSeconds, soundKey, soundFamily };

  p.setActiveAudioAlert({
    id: item.id,
    title: item.emoji,
    category: item.category,
    isContinuous: Boolean(playRes.isContinuous || isContinuous),
  });

  if (firebaseUser?.uid && !firebaseUser.isAnonymous && !item.isTest) {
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

  // Active-card state on every platform (queue + key matching). Windows draws its own card; AppModals hides the web one.
  p.setPersistentAlert({ ...item, ...alertSound, isContinuous: Boolean(playRes.isContinuous || isContinuous) });

  try {
    // Honor configured ring count (0 = continuous) + gap on the native Android alarm path.
    androidNative?.setRingPrefs?.(
      nativeKind,
      repeatCount === 'continuous' ? 0 : Number(repeatCount) || 1,
      Math.min(6, Math.max(1, ringPauseSeconds))
    );
  } catch { /* ignore */ }

  try {
    const medSafety = {
      ...(item.earliestSafeDoseAtMs !== undefined ? { earliestSafeDoseAtMs: item.earliestSafeDoseAtMs } : {}),
      ...(item.minimumDoseIntervalMinutes !== undefined ? { minimumDoseIntervalMinutes: item.minimumDoseIntervalMinutes } : {}),
      ...(item.remainingDoses !== undefined ? { remainingDoses: item.remainingDoses } : {}),
      ...(item.doseFollowUp !== undefined ? { doseFollowUp: item.doseFollowUp } : {}),
    };
    const nativeTitle = `${item.emoji} ${item.title}`;
    const nativeDesc = dedupeAlertBody(item.description, item.title);
    const nativeMeta = labelRepeatsTitle(item.sourceLabel, item.title) ? item.time12h : `${item.sourceLabel} · ${item.time12h}`;
    const nativeBody = nativeDesc ? `${nativeDesc}\n${nativeMeta}` : nativeMeta;
    const nativeContinuous = item.category === 'water' ? isContinuous : Boolean(playRes.isContinuous || isContinuous);
    if (androidNative?.triggerNativeAlarmEx) {
      // Full payload so native "تم" completes the exact habit/med and dismisses the exact occurrenceKey.
      androidNative.triggerNativeAlarmEx(JSON.stringify({
        title: nativeTitle,
        body: nativeBody,
        kind: nativeKind,
        continuous: nativeContinuous,
        snoozeMinutes: defaultSnooze,
        alarmId: item.occurrenceKey || item.id,
        medicationId: item.medicationId || '',
        doseTime24: item.medicationDoseTime24 || '',
        occurrenceKey: item.occurrenceKey || '',
        soundFamily,
        muted: soundKey === 'none',
        habitId: item.habitId || '',
        dayTaskId: item.dayTaskId || parseDayTaskAlarmId(item.occurrenceKey) || '',
        taskId: item.taskId || '',
        taskListId: item.taskListId || '',
        blockId: item.blockId || '',
        ...medSafety,
      }));
    } else {
      androidNative?.triggerNativeAlarm?.(nativeTitle, nativeBody, nativeKind, nativeContinuous, defaultSnooze);
    }
  } catch { /* ignore */ }

  try {
    const medSafety = {
      ...(item.earliestSafeDoseAtMs !== undefined ? { earliestSafeDoseAtMs: item.earliestSafeDoseAtMs } : {}),
      ...(item.minimumDoseIntervalMinutes !== undefined ? { minimumDoseIntervalMinutes: item.minimumDoseIntervalMinutes } : {}),
      ...(item.remainingDoses !== undefined ? { remainingDoses: item.remainingDoses } : {}),
      ...(item.doseFollowUp !== undefined ? { doseFollowUp: item.doseFollowUp } : {}),
    };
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
      habitId: item.habitId || '',
      dayTaskId: item.dayTaskId || parseDayTaskAlarmId(item.occurrenceKey) || '',
      taskId: item.taskId || '',
      taskListId: item.taskListId || '',
      blockId: item.blockId || '',
      soundFamily,
      muted: soundKey === 'none',
      theme: getActiveNativeTheme(),
      ...medSafety,
    }));
  } catch { /* ignore */ }

  // Previews stay on this device: never emitted or broadcast.
  if (!p.isRemoteSignal && !item.isTest) {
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
      soundFamily,
      muted: ruleMuted,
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
        soundFamily,
        muted: ruleMuted,
        startedAtMs: Date.now(),
      });
    }
  }
}
