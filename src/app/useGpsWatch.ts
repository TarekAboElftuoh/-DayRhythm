import { useEffect } from 'react';
import type React from 'react';
import type { LifeProfile } from '../types/dayrhythm';
import { DEFAULT_TZ, haversineDistanceKm, resolveOfflineCityName } from '../engines/prayerEngine';
import { detectIsMobileDeviceClient } from '../utils/appHelpers/misc';
import { hasSavedPreciseLocation, shouldAcceptFix, WATCH_MAX_AGE_MS, WATCH_MIN_MOVE_KM } from './gpsGuards';
import type { GpsFix, GpsRoute } from './travelGps';

interface Params {
  homeRef: React.MutableRefObject<LifeProfile>;
  enabled: boolean;
  lastCoordsRef: React.MutableRefObject<{ lat: number; lng: number }>;
  applyFix: (fix: GpsFix, precise: boolean) => GpsRoute;
  refineCityName: (fix: GpsFix, route: GpsRoute) => void;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
}

/** Mobile auto-watch: >=1 km moves only; coarse/stale fixes never overwrite precise coords. */
export function useGpsWatch(p: Params) {
  useEffect(() => {
    if (!p.enabled || !detectIsMobileDeviceClient()) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    let watchId: number | null = null;
    let failureShown = false;
    let disposed = false;
    let permStatus: PermissionStatus | null = null;
    const startWatch = () => {
      if (disposed || watchId !== null) return;
      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          const prev = p.lastCoordsRef.current;
          if (Date.now() - pos.timestamp > WATCH_MAX_AGE_MS) return;
          const saved = hasSavedPreciseLocation(p.homeRef.current);
          if (!shouldAcceptFix({ isMobile: true, precise: true, accuracyM: pos.coords.accuracy, hasSavedPrecise: saved })) return;
          const lat = Math.round(pos.coords.latitude * 10000) / 10000;
          const lng = Math.round(pos.coords.longitude * 10000) / 10000;
          const movedKm = haversineDistanceKm(
            { id: 'prev', nameAr: '', nameEn: '', lat: prev.lat, lng: prev.lng, tzOffsetHours: 2 },
            { id: 'curr', nameAr: '', nameEn: '', lat, lng, tzOffsetHours: 2 }
          );
          if (movedKm < WATCH_MIN_MOVE_KM) return;
          const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone || DEFAULT_TZ;
          const cityName = resolveOfflineCityName(lat, lng, browserTz);
          p.lastCoordsRef.current = { lat, lng };
          const fix: GpsFix = { lat, lng, cityName, timeZone: browserTz };
          const route = p.applyFix(fix, true);
          if (route === 'skip') return;
          p.showToast(`📍 انتقلت ${movedKm.toFixed(1)} كم — تم تحديث المواقيت: ${cityName}`);
          p.refineCityName(fix, route);
        },
        (err) => {
          // Timeouts repeat every few seconds; report a real failure once per watch.
          if (failureShown || err.code === err.TIMEOUT) return;
          failureShown = true;
          p.showToast('تعذر تتبع الموقع تلقائياً — تأكد من تفعيل الموقع', 'error');
        },
        { enableHighAccuracy: true, maximumAge: 60_000, timeout: 12_000 }
      );
    };
    const checkAndStart = () => {
      if (disposed || watchId !== null) return;
      if (navigator.permissions?.query) {
        navigator.permissions.query({ name: 'geolocation' }).then((perm) => {
          if (disposed) return;
          permStatus = perm;
          if (perm.state === 'granted') startWatch();
          perm.onchange = () => { if (perm.state === 'granted') startWatch(); };
        }).catch(() => {});
      }
    };
    checkAndStart();
    window.addEventListener('dayrhythm:permissions-changed', checkAndStart);
    return () => {
      disposed = true;
      window.removeEventListener('dayrhythm:permissions-changed', checkAndStart);
      if (permStatus) permStatus.onchange = null;
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.enabled, p.showToast]);
}
