import type React from 'react';
import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';
import type { TaskSoundCategory } from '../types/dayrhythm';
import { stopContinuousAlert } from '../engines/audioEngine';
import { cancelVibration } from '../services/hapticBridge';
import { stopNativeAlerts } from '../utils/deviceHelpers';
import { alertRef } from './nativeCard';

export interface CloseTestAlertDeps {
  setActiveAudioAlert: React.Dispatch<React.SetStateAction<{ id: string; title: string; category: TaskSoundCategory; isContinuous?: boolean } | null>>;
  setPersistentAlert: React.Dispatch<React.SetStateAction<PersistentAlertItem | null>>;
  setAlarmRinging: React.Dispatch<React.SetStateAction<boolean>>;
  persistentAlertRef: React.MutableRefObject<PersistentAlertItem | null>;
  activeOccurrenceKeyRef: React.MutableRefObject<string | undefined>;
}

/** Test/preview card: local cleanup only. No dismissed key, cloud write, cross-device emit or toast. */
export function closeTestAlert(item: PersistentAlertItem, d: CloseTestAlertDeps): void {
  stopContinuousAlert();
  stopNativeAlerts(alertRef(item));
  cancelVibration();
  d.activeOccurrenceKeyRef.current = undefined;
  d.persistentAlertRef.current = null;
  d.setActiveAudioAlert(null);
  d.setPersistentAlert(null);
  d.setAlarmRinging(false);
}
