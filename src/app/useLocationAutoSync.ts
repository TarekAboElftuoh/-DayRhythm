import { useEffect, useRef, useState } from 'react';
import type React from 'react';
import type { LifeProfile, TravelState } from '../types/dayrhythm';
import { browserTimeZone } from '../engines/prayer/browserTimeZone';
import { onCloudHydrated } from '../services/cloudState/syncDiagnostics';
import { detectIsMobileDeviceClient } from '../utils/appHelpers/misc';
import { autoLocateDesktop, followZoneChange, needsAutoLocate } from './locationBootstrap';
import { fetchIpGeoFix } from './ipGeoFix';
import type { GpsFix } from './travelGps';

interface Params {
  lifeProfile: LifeProfile;
  needsAuth: boolean;
  travelStateRef: React.MutableRefObject<TravelState>;
  applyFix: (fix: GpsFix, precise: boolean) => unknown;
  detectGps: () => Promise<void>;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
}

async function geolocationGranted(): Promise<boolean> {
  try {
    return (await navigator.permissions?.query({ name: 'geolocation' }))?.state === 'granted';
  } catch {
    return false;
  }
}

export function useLocationAutoSync(p: Params) {
  const { autoLocationSync, currentTimeZone } = p.lifeProfile;
  const deps = (browserTz: string) => ({
    browserTz,
    geolocationGranted,
    fetchIp: fetchIpGeoFix,
    apply: (fix: GpsFix) => { p.applyFix(fix, false); },
    detectGps: p.detectGps,
  });

  // A signed-in account waits for its cloud profile before anything is judged "unconfigured".
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => onCloudHydrated(() => setHydrated(true)), []);

  const locatedRef = useRef(false);
  useEffect(() => {
    if (locatedRef.current || !(p.needsAuth || hydrated)) return;
    if (!autoLocationSync || detectIsMobileDeviceClient()) return;
    if (p.travelStateRef.current.active || !needsAutoLocate(p.lifeProfile)) return;
    locatedRef.current = true;
    void autoLocateDesktop(p.lifeProfile, deps(browserTimeZone()));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, p.needsAuth, p.lifeProfile, autoLocationSync]);

  const autoSyncedTzRef = useRef<string | null>(null);
  useEffect(() => {
    if (!autoLocationSync || !detectIsMobileDeviceClient()) return;
    const browserTz = browserTimeZone();
    if (browserTz === currentTimeZone || autoSyncedTzRef.current === browserTz) return;
    autoSyncedTzRef.current = browserTz;
    const travelling = p.travelStateRef.current.active;
    void followZoneChange({ ...deps(browserTz), travelling }).then((located) => {
      p.showToast(
        located
          ? '🌍 منطقة زمنية جديدة — تم تحديث المواقيت والنوم'
          : '📍 منطقة زمنية جديدة — حدّث موقعك لضبط المواقيت'
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoLocationSync, currentTimeZone, p.detectGps, p.showToast]);
}
