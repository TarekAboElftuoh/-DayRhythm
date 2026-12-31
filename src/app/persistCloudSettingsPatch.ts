import type { UseCloudSyncHandlersParams } from './useCloudSettingsWriter';
import type { AccountHydration } from './accountHydration';
import { enqueueCloudSettingsSave, mergeUserSettingsPayloads } from '../services/cloudState/hydrationAndSettings';
import type { UserSettingsPayload } from '../services/cloudState/types';
import type { SyncedRhythmPayload } from '../firebase/typesAndDefaults';
import { RHYTHM_FIELD_GROUPS } from '../utils/appHelpers/misc';
import { sanitizeRhythmPayload } from './sanitizers';
import { toPlainRecord } from './syncBoundaryGuards';
import { confirmSettingsWrite } from './settingsOutbox';

type CloudWriteRefs = Pick<UseCloudSyncHandlersParams,
  'account' | 'recentCloudWriteTimestampsRef' | 'pendingBurstPatchRef' |
  'pendingBurstFlushTimerRef' | 'setFirestoreSynced' | 'lastServerFieldsRef'
>;

export async function persistCloudSettingsPatch(
  p: CloudWriteRefs,
  session: AccountHydration,
  payload: Partial<UserSettingsPayload>,
  urgent: boolean,
  nowBurstMs: number
): Promise<void> {
  const { uid } = session;
  p.recentCloudWriteTimestampsRef.current = p.recentCloudWriteTimestampsRef.current.filter((ts) => nowBurstMs - ts < 4000);
  if (!urgent && p.recentCloudWriteTimestampsRef.current.length >= 6) {
    p.pendingBurstPatchRef.current = mergeUserSettingsPayloads(p.pendingBurstPatchRef.current, payload);
    if (p.pendingBurstFlushTimerRef.current === null) {
      p.pendingBurstFlushTimerRef.current = window.setTimeout(() => {
        if (p.account.current !== session) return;
        flushBurst();
      }, 1200);
    }
    return;
  }
  p.recentCloudWriteTimestampsRef.current.push(nowBurstMs);

  flushBurst();
  await persist(payload, urgent);

  function flushBurst(): void {
    if (p.pendingBurstFlushTimerRef.current !== null) window.clearTimeout(p.pendingBurstFlushTimerRef.current);
    p.pendingBurstFlushTimerRef.current = null;
    const queued = p.pendingBurstPatchRef.current;
    p.pendingBurstPatchRef.current = null;
    if (queued) void persist(queued, false);
  }

  async function persist(batch: Partial<UserSettingsPayload>, immediate: boolean) {
    try {
      await enqueueCloudSettingsSave(uid, batch, immediate, onSaved);
    } catch (err) {
      console.error('[CloudSync] enqueueCloudSettingsSave error:', err);
    }
  }

  /** Runs from the queue, so a save that lands after its caller gave up still settles the edit. */
  function onSaved(written: Partial<UserSettingsPayload>): void {
    // By uid: the same account may have re-hydrated since; after sign-out nothing may rewrite the outbox.
    if (p.account.current?.uid !== uid) return;
    confirmSettingsWrite(uid, written);
    p.setFirestoreSynced(true);
    try {
      const present = toPlainRecord(written);
      const sanitized = sanitizeRhythmPayload(written as SyncedRhythmPayload);
      const sanitizedFull = toPlainRecord(sanitized);
      const updatedFields: Record<string, string> = {};
      for (const group of RHYTHM_FIELD_GROUPS) {
        for (const key of group) {
          if (present[key] !== undefined) updatedFields[key] = JSON.stringify(sanitizedFull[key] ?? null);
        }
      }
      p.lastServerFieldsRef.current = { ...p.lastServerFieldsRef.current, ...updatedFields };
    } catch { /* ignore */ }
  }
}
