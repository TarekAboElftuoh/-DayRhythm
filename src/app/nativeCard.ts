import { useEffect, useRef } from 'react';
import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';
import type { TaskSoundCategory } from '../types/dayrhythm';
import { closeNativeCard } from '../utils/deviceHelpers';
import { completeAlertItem, type CompleteAlertDeps } from './completeAlertItem';

/** Windows card "تم": one event carrying every item id (see NativeAlertPayload.cs). */
export const NATIVE_DONE_EVENT = 'dayrhythm:alert-done';

export interface NativeDoneDetail {
  id?: string;
  occurrenceKey?: string;
  title?: string;
  category?: string;
  isHydration?: boolean;
  habitId?: string;
  medicationId?: string;
  medicationDoseTime24?: string;
  dayTaskId?: string;
  taskId?: string;
  taskListId?: string;
  blockId?: string;
}

/** The name a native card is opened and closed by: occurrenceKey, else the alert id. */
export function alertRef(alert: { occurrenceKey?: string; id?: string } | null | undefined): string {
  return alert?.occurrenceKey || alert?.id || '';
}

/** The displayed card when the event is about it, else an item rebuilt from the native ids. */
export function resolveNativeDoneItem(
  current: PersistentAlertItem | null,
  d: NativeDoneDetail
): { item: PersistentAlertItem; isCurrent: boolean } {
  if (current && alertRef(current) === alertRef(d)) return { item: current, isCurrent: true };
  return {
    isCurrent: false,
    item: {
      id: d.id || '',
      occurrenceKey: d.occurrenceKey || undefined,
      emoji: '',
      title: d.title || '',
      sourceLabel: '',
      time12h: '',
      category: (d.category || 'general') as TaskSoundCategory,
      createdAtMs: 0,
      durationMs: 0,
      isHydration: Boolean(d.isHydration),
      habitId: d.habitId || undefined,
      medicationId: d.medicationId || undefined,
      medicationDoseTime24: d.medicationDoseTime24 || undefined,
      dayTaskId: d.dayTaskId || undefined,
      taskId: d.taskId || undefined,
      taskListId: d.taskListId || undefined,
      blockId: d.blockId || undefined,
    },
  };
}

export function useNativeCardDone(p: {
  persistentAlert: PersistentAlertItem | null;
  completeDeps: CompleteAlertDeps;
  handleAcknowledgeAudioAlert: (opts?: { occurrenceKey?: string; completeLocal?: () => void }) => void;
  handleStopSmartChargeAlert: () => void;
}): void {
  const latest = useRef(p);
  latest.current = p;
  useEffect(() => {
    const onDone = (ev: Event) => {
      const detail = (ev as CustomEvent<NativeDoneDetail>).detail;
      if (!detail) return;
      const { persistentAlert, completeDeps, handleAcknowledgeAudioAlert, handleStopSmartChargeAlert } = latest.current;
      if (detail.id?.startsWith('charge_')) {
        handleStopSmartChargeAlert();
        return;
      }
      const { item, isCurrent } = resolveNativeDoneItem(persistentAlert, detail);
      const completeLocal = () => completeAlertItem(item, completeDeps);
      // A key-less event for a card that is gone must not close whatever replaced it.
      if (isCurrent || detail.occurrenceKey) {
        handleAcknowledgeAudioAlert({ occurrenceKey: detail.occurrenceKey || undefined, completeLocal });
      } else {
        completeLocal();
      }
    };
    window.addEventListener(NATIVE_DONE_EVENT, onDone);
    return () => window.removeEventListener(NATIVE_DONE_EVENT, onDone);
  }, []);
}

/** When the card leaves the screen, close the native card / notification carrying the same ref. */
export function useNativeCardSync(alert: PersistentAlertItem | null): void {
  const shownRef = useRef('');
  useEffect(() => {
    const next = alertRef(alert);
    // A direct swap needs no close: presenting the new alert already replaces the native card.
    if (!next && shownRef.current) closeNativeCard(shownRef.current);
    shownRef.current = next;
  }, [alert]);
}
