import type React from 'react';
import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';
import type { EmitCrossDeviceSync } from '../types/appTypes';
import { stopContinuousAlert } from '../engines/audioEngine';
import { getDateIsoInTimeZone } from '../engines/prayerEngine';
import { stopNativeAlerts } from '../utils/deviceHelpers';
import { isBlockAlert, type ActiveAlertRef } from './alertMatch';
import { removeQueuedAlerts } from './alertQueue';
import { cancelSnoozeTimersForTarget } from './alertSnoozeTimers';

/** A toggled/deleted timeline block closes only its own card; an unrelated open card keeps ringing. */
export function dismissBlockAlert(
  p: {
    activeTimeZone: string;
    persistentAlertRef: React.MutableRefObject<ActiveAlertRef | null>;
    setActiveAudioAlert: (value: null) => void;
    setPersistentAlert: (value: PersistentAlertItem | null) => void;
    setAlarmRinging: (value: boolean) => void;
    emitCrossDeviceSync: EmitCrossDeviceSync;
  },
  blockId: string,
  action: 'block_completed' | 'block_deleted'
): void {
  const todayIso = getDateIsoInTimeZone(p.activeTimeZone);
  cancelSnoozeTimersForTarget({ blockId });
  removeQueuedAlerts((i) => isBlockAlert(i, blockId, todayIso));

  const shown = p.persistentAlertRef.current;
  const matched = Boolean(shown && isBlockAlert(shown, blockId, todayIso));
  if (matched) {
    stopContinuousAlert();
    stopNativeAlerts();
    p.setActiveAudioAlert(null);
    p.setPersistentAlert(null);
    p.setAlarmRinging(false);
  }
  p.emitCrossDeviceSync('alarm_dismiss', action, undefined, {
    blockId,
    alertId: blockId,
    occurrenceKey: matched ? shown?.occurrenceKey : undefined,
  });
}
