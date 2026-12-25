import { useEffect, useRef } from 'react';
import { getAndroidBridge } from '../services/nativeBridgeTypes';
import { STORAGE_KEY } from '../utils/appHelpers/storage';
import { toPlainRecord } from './syncBoundaryGuards';

/** Tells the phone when the alert-slider link changes. Reads storage after every render and every minute; no-op if unchanged. */
export function useAlertSliderPreferenceSync(): void {
  const sliderPreferenceRef = useRef<{ raw: string | null; linked: boolean } | null>(null);
  useEffect(() => {
    const bridge = getAndroidBridge();
    if (!bridge?.scheduleExactAlarms) return;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const previous = sliderPreferenceRef.current;
      if (previous?.raw === raw) return;
      const settings = toPlainRecord(raw ? JSON.parse(raw) : null);
      const linked = toPlainRecord(settings.deviceSettings).alertSliderEnabled !== false;
      if (previous?.linked !== linked) {
        // A settings-only wrapper leaves the cached alarm schedule intact.
        bridge.scheduleExactAlarms(JSON.stringify({ alertSliderLinked: linked }));
      }
      sliderPreferenceRef.current = { raw, linked };
    } catch { /* ignore */ }
  });
}
