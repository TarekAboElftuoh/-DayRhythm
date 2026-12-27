import { addDismissedKeys } from './alarmOccurrenceGuard';
import { saveDismissedKeyToCloud } from '../services/cloudState/alarms';
import { setCloudAlertSession } from '../services/cloudState/alertSessions';

export interface CommitAlertDoneParams {
  /** Exact occurrence key of the alert being completed (never guessed from a ref when the source provides it). */
  occurrenceKey?: string;
  alertId?: string;
  effectiveUid?: string;
  clientId: string;
  /** Habit / medication / water completion. Runs synchronously BEFORE any cloud write. */
  completeLocal?: () => void;
  /** Closes the UI (overlay / native card). Always runs last, even if a cloud write throws. */
  closeUi: () => void;
}

/**
 * One atomic "تم": local first (dismissed key + completion), then cloud, then UI.
 * Local writes are synchronous so a crash/offline/refresh can never re-fire a completed occurrence.
 */
export function commitAlertDone(p: CommitAlertDoneParams): void {
  const key = p.occurrenceKey || undefined;
  try {
    if (key) addDismissedKeys([key]);
    p.completeLocal?.();
  } catch { /* local best-effort; continue to cloud + close */ }

  try {
    if (p.effectiveUid) {
      if (key) void saveDismissedKeyToCloud(p.effectiveUid, key).catch(() => undefined);
      void setCloudAlertSession(p.effectiveUid, {
        status: 'dismissed',
        alertId: p.alertId || 'all',
        occurrenceKey: key,
        dismissedBy: p.clientId,
        dismissedAtMs: Date.now(),
      }).catch(() => undefined);
    }
  } catch { /* cloud best-effort */ }

  p.closeUi();
}
