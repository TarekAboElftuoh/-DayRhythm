import { waterAlertOpId, waterSlotFromOpId } from '../engines/hydration/hydrationDays';
import { medDateOfSignal } from '../engines/rhythm/medDayContext';
import { getAndroidBridge } from '../services/nativeBridgeTypes';
import type { LogWaterCupOptions } from './useHydrationHandlers';

export interface RemoteHabitRelayCheck {
  kind?: unknown;
  occurrenceKey?: unknown;
  habitId?: unknown;
  action?: unknown;
  bypassSanctuary?: unknown;
}

/** Android's native ExactAlarmScheduler owns phone habit alarms; drop non-test remote PC habit relays. */
export function shouldSuppressRemoteHabitOnAndroid(detail?: RemoteHabitRelayCheck | null): boolean {
  if (!detail || !getAndroidBridge()?.scheduleExactAlarms) return false;
  if (detail.bypassSanctuary === true || detail.action === 'test_ring') return false;
  const kind = typeof detail.kind === 'string' ? detail.kind : '';
  const occ = typeof detail.occurrenceKey === 'string' ? detail.occurrenceKey : '';
  const habitId = typeof detail.habitId === 'string' ? detail.habitId : '';
  return kind === 'habit' || occ.startsWith('habit_') || habitId.length > 0;
}

export interface RemoteConfirmationInput {
  action?: string;
  extra?: Record<string, unknown>;
  fallbackOpId: string;
  occurrenceKey?: string;
  alertId?: string;
  logWaterCup: (opts?: LogWaterCupOptions) => void;
  toggleMedication: (medId: string, doseTime?: string, opts?: { fromRemote?: boolean; dateIso?: string }) => void;
}

/** Deduplicates sync opIds in a bounded Set; returns true when already seen. */
export function claimSyncOpId(seen: Set<string>, opId: string | undefined, maxSize = 200): boolean {
  if (!opId) return false;
  if (seen.has(opId)) return true;
  seen.add(opId);
  if (seen.size > maxSize) {
    const oldest = seen.values().next().value;
    if (oldest) seen.delete(oldest);
  }
  return false;
}

/**
 * Applies remote water / medication confirmations from Spirc or Firestore.
 * Water is ONLY logged on explicit `water_confirmed` (never on dismiss/snooze signals that carry `kind: 'water'`).
 */
export function applyRemoteAlertConfirmation(input: RemoteConfirmationInput): void {
  const { action, extra, fallbackOpId, occurrenceKey, alertId } = input;
  if (action === 'water_confirmed') {
    const alertKey = occurrenceKey || alertId;
    const explicitOpId = typeof extra?.waterOpId === 'string' && extra.waterOpId.trim() ? extra.waterOpId.trim() : '';
    const waterOpId = explicitOpId || waterAlertOpId(alertKey) || fallbackOpId;
    const dateKey = typeof extra?.hydrationDateKey === 'string' ? extra.hydrationDateKey : undefined;
    const slot = extra?.slotIndex;
    // A sender that drops `slotIndex` must not let the cup fall into the first gap (cup 7 landing on cup 1).
    const slotIndex = typeof slot === 'number' && Number.isInteger(slot) ? slot : waterSlotFromOpId(waterOpId);
    input.logWaterCup({ fromRemote: true, waterOpId, dateKey, slotIndex, alertKey });
    return;
  }
  if (action === 'medication_confirmed' || action === 'med_confirmed') {
    const medId = (extra?.medicationId as string) || (extra?.medId as string) || alertId;
    const doseTime = (extra?.doseTime24 as string) || (extra?.doseTime as string);
    if (medId && medId !== 'all' && medId !== 'medication') {
      input.toggleMedication(medId, doseTime, { fromRemote: true, dateIso: medDateOfSignal(extra) });
    }
  }
}
