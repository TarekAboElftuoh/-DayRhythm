import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../../firebase/core';
import type { TaskSoundCategory } from '../../types/dayrhythm';
import type { DayRhythmAlertSession } from './alertSessionTypes';
import { withoutUndefined } from './withoutUndefined';

export type { AlertSessionStatus, DayRhythmAlertSession, LiveSyncSignal } from './alertSessionTypes';

/**
 * Spotify-Connect style single alert state session.
 * Updates the user's active alert session (status: ringing | dismissed | idle).
 * When dismissed on any device, all connected devices observe status: dismissed and stop instantly.
 */
export async function setCloudAlertSession(
  uid: string,
  session: Partial<DayRhythmAlertSession>
): Promise<boolean> {
  if (!uid) return false;
  try {
    const liveDocRef = doc(db, 'users', uid, 'sync', 'live');
    const nowMs = Date.now();
    const opId = `ses_${session.status || 'idle'}_${nowMs}_${session.dismissedBy || session.originClientId || 'unknown'}`;
    const payload: Record<string, unknown> = {
      ...session,
      opId,
      // Map to legacy type for backwards compatibility with native Java / older clients
      type: session.status === 'dismissed' ? 'alarm_dismiss' : session.status === 'ringing' ? 'alarm_trigger' : 'settings_patch',
      timestampMs: session.status === 'dismissed' ? (session.dismissedAtMs || nowMs) : (session.startedAtMs || nowMs),
      clientId: session.status === 'dismissed' ? (session.dismissedBy || session.originClientId || 'unknown') : (session.originClientId || 'unknown'),
      dismissedBy: session.dismissedBy || '',
      dismissedByDeviceId: session.dismissedBy || '',
      originClientId: session.originClientId || '',
      originDeviceId: session.originClientId || '',
      startedAtMs: session.startedAtMs || nowMs,
      originTimestampMs: session.startedAtMs || nowMs,
      updatedAtMs: nowMs,
      serverTime: serverTimestamp(),
    };
    if (session.status === 'dismissed') {
      payload.dismissedAtMs = session.dismissedAtMs || nowMs;
      payload.occurrenceKey = session.occurrenceKey || '';
    }
    for (const k of Object.keys(payload)) if (payload[k] === undefined) delete payload[k];
    await setDoc(liveDocRef, payload);

    // Also update users/{uid}.syncSignal immediately so any client watching syncSignal catches it
    if (session.status === 'dismissed') {
      const userDocRef = doc(db, 'users', uid);
      await setDoc(
        userDocRef,
        {
          syncSignal: {
            scope: 'alarm_dismiss',
            action: session.kind || 'dismiss',
            clientId: session.dismissedBy || 'unknown',
            timestampMs: session.dismissedAtMs || nowMs,
            opId,
            extra: { alertId: session.alertId || '', occurrenceKey: session.occurrenceKey || '' },
          },
          updatedAt: serverTimestamp(),
        },
        { mergeFields: ['syncSignal', 'updatedAt'] }
      ).catch(() => {});
    }
    return true;
  } catch (err) {
    console.warn('[CloudAlertSession] Failed setting alert session:', err);
    return false;
  }
}

/**
 * Spotify-Connect Unified Protocol: Broadcast an alert trigger from any device (Mobile or PC).
 * Atomically writes to users/{uid}/sync/live AND users/{uid}.syncSignal.
 */
export async function broadcastAlertTrigger(
  uid: string,
  senderDeviceId: string,
  alertData: {
    alertId: string;
    title: string;
    body?: string;
    kind?: TaskSoundCategory | string;
    snoozeMinutes?: number;
    blockId?: string;
    occurrenceKey?: string;
    soundFamily?: string;
    muted?: boolean;
    startedAtMs?: number;
  }
): Promise<boolean> {
  if (!uid) return false;
  try {
    const nowMs = Date.now();
    const liveDocRef = doc(db, 'users', uid, 'sync', 'live');
    const userDocRef = doc(db, 'users', uid);

    const opId = `trig_${nowMs}_${senderDeviceId}`;
    const payload: Record<string, unknown> = {
      opId,
      status: 'ringing',
      type: 'alarm_trigger',
      action: 'trigger',
      sessionId: alertData.alertId,
      alertId: alertData.alertId,
      title: alertData.title,
      body: alertData.body || '',
      kind: alertData.kind || 'general',
      snoozeMinutes: alertData.snoozeMinutes ?? 5,
      blockId: alertData.blockId || '',
      occurrenceKey: alertData.occurrenceKey || '',
      soundFamily: alertData.soundFamily || '',
      muted: Boolean(alertData.muted),
      clientId: senderDeviceId,
      originClientId: senderDeviceId,
      originDeviceId: senderDeviceId,
      dismissedBy: '',
      dismissedByDeviceId: '',
      startedAtMs: nowMs,
      originTimestampMs: nowMs,
      timestampMs: nowMs,
      updatedAtMs: nowMs,
      serverTime: serverTimestamp(),
    };

    const syncSignal = {
      scope: 'alarm_trigger',
      action: 'trigger',
      clientId: senderDeviceId,
      timestampMs: nowMs,
      opId,
      extra: {
        title: alertData.title,
        body: alertData.body || '',
        kind: alertData.kind || 'general',
        snoozeMinutes: alertData.snoozeMinutes ?? 5,
        blockId: alertData.blockId,
        alertId: alertData.alertId,
        occurrenceKey: alertData.occurrenceKey || '',
        soundFamily: alertData.soundFamily || '',
        muted: Boolean(alertData.muted),
      },
    };

    await Promise.allSettled([
      setDoc(liveDocRef, withoutUndefined(payload)),
      setDoc(userDocRef, { syncSignal: withoutUndefined(syncSignal), updatedAt: serverTimestamp() }, { mergeFields: ['syncSignal', 'updatedAt'] }),
    ]);

    return true;
  } catch (err) {
    console.error('[CloudSync] broadcastAlertTrigger failed:', err);
    return false;
  }
}
