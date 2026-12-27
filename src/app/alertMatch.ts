import { getWindowsWebView } from '../services/nativeBridgeTypes';

/** The alert currently on screen (web card, Android WebView, or the Windows native card). */
export interface ActiveAlertRef {
  id: string;
  createdAtMs: number;
  occurrenceKey?: string;
  category?: string;
  blockId?: string;
  dayTaskId?: string;
  medicationId?: string;
  medicationDoseTime24?: string;
}

export interface DismissSignal {
  occurrenceKey?: string;
  alertId?: string;
  action?: string;
  timestampMs?: number;
  /** Medication signals: which dose, so one dose never closes its sibling's card. */
  doseTime24?: string;
}

const STALE_TOLERANCE_MS = 120_000;

/** Windows shell: it draws its own card, so the web overlay stays hidden while state is still tracked. */
export function isWindowsWebView(): boolean {
  return Boolean(getWindowsWebView()?.postMessage);
}

/**
 * May this dismissal close the displayed card?
 * Keyed signal: exact occurrenceKey only. Unkeyed: the alertId must name this card;
 * with no identifier at all it only closes a card that has no occurrenceKey.
 * Nothing displayed → true (only sound/native cleanup is left to do).
 */
export function shouldCloseActive(active: ActiveAlertRef | null | undefined, signal: DismissSignal): boolean {
  if (!active) return true;
  if (signal.occurrenceKey) return signal.occurrenceKey === active.occurrenceKey;
  // An unkeyed signal older than the card cannot be about it.
  if (signal.timestampMs && signal.timestampMs + STALE_TOLERANCE_MS < active.createdAtMs) return false;
  const named = signal.alertId && signal.alertId !== 'all' ? signal.alertId : undefined;
  const id = named ?? (signal.action === 'water_confirmed' ? 'water' : undefined);
  if (!id) return !active.occurrenceKey;
  if (id === active.id) return true;
  if (id === 'charge') return active.id.startsWith('charge_');
  if (id === 'water') return active.category === 'water';
  if (id === 'medication') return active.category === 'medication';
  if (id === active.medicationId) return isActiveMedicationAlert(active, id, signal.doseTime24);
  return id === active.blockId;
}

/**
 * `dayrhythm:alert-dismissed`. 'close' = the sender already synced it, just drop the card.
 * 'ack' = the page must record and sync it (Windows `win_dismiss` does no cloud work itself).
 */
export function dismissDecision(
  active: ActiveAlertRef | null | undefined,
  detail: { remote?: boolean; occurrenceKey?: string; alertId?: string; action?: string; blockId?: string; dayTaskId?: string } | null | undefined
): 'ignore' | 'close' | 'ack' {
  const signal = {
    occurrenceKey: detail?.occurrenceKey || undefined,
    alertId: detail?.alertId || undefined,
    action: detail?.action,
  };
  if (detail?.remote && detail.action === 'reschedule' && (detail.blockId || detail.dayTaskId)) {
    if (!active) return 'ignore';
    if (active.occurrenceKey) return active.occurrenceKey === detail.occurrenceKey ? 'close' : 'ignore';
    const matches = detail.blockId ? active.blockId === detail.blockId : active.dayTaskId === detail.dayTaskId;
    return matches ? 'close' : 'ignore';
  }
  if (detail?.remote && detail.action !== 'win_dismiss') return shouldCloseActive(active, signal) ? 'close' : 'ignore';
  // A keyed late dismissal is still recorded; the acknowledge handler leaves other cards alone.
  if (signal.occurrenceKey) return 'ack';
  return shouldCloseActive(active, signal) ? 'ack' : 'ignore';
}

/**
 * Is this card the given timeline block's occurrence for the day? Keyed cards need the exact
 * `<blockId>_<date>_<minute>` key; only key-less (snoozed) cards fall back to blockId.
 */
export function isBlockAlert(
  alert: { occurrenceKey?: string; blockId?: string },
  blockId: string,
  dateIso: string
): boolean {
  const key = alert.occurrenceKey;
  if (!key) return alert.blockId === blockId;
  const prefix = `${blockId}_${dateIso}_`;
  return key.startsWith(prefix) && /^\d+$/.test(key.slice(prefix.length));
}

export function isActiveWaterAlert(active: ActiveAlertRef | null | undefined): boolean {
  return !active || active.category === 'water';
}

export function isActiveMedicationAlert(
  active: ActiveAlertRef | null | undefined,
  medicationId: string,
  doseTime24?: string
): boolean {
  if (!active) return true;
  if (active.medicationId !== medicationId) return false;
  return !doseTime24 || !active.medicationDoseTime24 || active.medicationDoseTime24 === doseTime24;
}
