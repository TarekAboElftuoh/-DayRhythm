import { useCallback, useEffect, useRef } from 'react';
import type React from 'react';
import type { LifeProfile, TravelState } from '../types/dayrhythm';
import {
  haversineDistanceKm,
  PRESET_LOCATIONS,
  resolveOfflineCityName,
  reverseGeocodeCityName,
} from '../engines/prayerEngine';
import { detectIsMobileDeviceClient } from '../utils/appHelpers/misc';
import { sanitizeLifeProfile } from './sanitizers';
import { recordDeviceLocationFix } from './hydrationMerge';
import { routeGpsFix, travelWithGpsFix, type GpsFix, type GpsRoute } from './travelGps';

export interface UseGpsLocationSyncParams {
  lifeProfile: LifeProfile;
  needsAuth: boolean;
  setIsDetectingGps: React.Dispatch<React.SetStateAction<boolean>>;
  setLocationResolutionState: React.Dispatch<
    React.SetStateAction<'idle' | 'resolving_gps' | 'gps_locked' | 'timezone_fallback'>
  >;
  updateLifeProfileLocal: (updater: (prev: LifeProfile) => LifeProfile) => void;
  travelStateRef: React.MutableRefObject<TravelState>;
  onTravelLocationChange: (next: TravelState) => void;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
}

export function useGpsLocationSync(p: UseGpsLocationSyncParams) {
  const lastCoordsRef = useRef<{ lat: number; lng: number }>({
    lat: p.lifeProfile.currentLat,
    lng: p.lifeProfile.currentLng,
  });
  useEffect(() => {
    lastCoordsRef.current = { lat: p.lifeProfile.currentLat, lng: p.lifeProfile.currentLng };
  }, [p.lifeProfile.currentLat, p.lifeProfile.currentLng]);

  // Refs: the callbacks below keep their first-render closures.
  const homeRef = useRef(p.lifeProfile);
  homeRef.current = p.lifeProfile;
  const travelChangeRef = useRef(p.onTravelLocationChange);
  travelChangeRef.current = p.onTravelLocationChange;

  /** Single write path for a position: home profile normally, travel location while travelling. */
  const applyFix = useCallback((fix: GpsFix, precise: boolean): GpsRoute => {
    const travel = p.travelStateRef.current;
    const home = { lat: homeRef.current.currentLat, lng: homeRef.current.currentLng };
    const route = routeGpsFix(travel, home, fix, precise);
    if (route === 'home') {
      recordDeviceLocationFix({ currentCityName: fix.cityName, currentTimeZone: fix.timeZone, currentLat: fix.lat, currentLng: fix.lng });
      p.updateLifeProfileLocal((prev) =>
        sanitizeLifeProfile({ ...prev, currentCityName: fix.cityName, currentTimeZone: fix.timeZone, currentLat: fix.lat, currentLng: fix.lng })
      );
    } else if (route === 'travel') {
      travelChangeRef.current(travelWithGpsFix(travel, fix, home));
    }
    return route;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refineCityName = useCallback((fix: GpsFix, route: GpsRoute) => {
    if (route === 'skip') return;
    void reverseGeocodeCityName(fix.lat, fix.lng, fix.cityName).then((refined) => {
      if (!refined || refined === fix.cityName) return;
      const travel = p.travelStateRef.current;
      if (route === 'home') {
        if (!travel.active) p.updateLifeProfileLocal((prev) => sanitizeLifeProfile({ ...prev, currentCityName: refined }));
      } else if (travel.active && travel.location.lat === fix.lat && travel.location.lng === fix.lng) {
        travelChangeRef.current({ ...travel, location: { ...travel.location, nameAr: refined, nameEn: refined }, updatedAt: Date.now() });
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleDetectGpsLocation = useCallback(async () => {
    const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Cairo';
    const isMobileClient = detectIsMobileDeviceClient();

    const tryIpGeolocationFallback = async (): Promise<boolean> => {
      try {
        const res = await fetch('https://get.geojs.io/v1/ip/geo.json', {
          signal: AbortSignal.timeout ? AbortSignal.timeout(6000) : undefined,
        });
        if (!res.ok) return false;
        const geo = (await res.json()) as {
          latitude?: string | number;
          longitude?: string | number;
          city?: string;
          timezone?: string;
        };
        const lat = Number(geo.latitude);
        const lng = Number(geo.longitude);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
        const roundedLat = Math.round(lat * 10000) / 10000;
        const roundedLng = Math.round(lng * 10000) / 10000;
        const tz = geo.timezone || browserTz;
        const offlineCity = resolveOfflineCityName(roundedLat, roundedLng, tz);
        const displayCity = geo.city ? `${geo.city}` : offlineCity;
        lastCoordsRef.current = { lat: roundedLat, lng: roundedLng };
        const fix: GpsFix = { lat: roundedLat, lng: roundedLng, cityName: displayCity, timeZone: tz };
        const route = applyFix(fix, false);
        p.setLocationResolutionState('gps_locked');
        p.showToast(
          route === 'skip'
            ? '✈️ وضع السفر مفعّل — موقعك الأساسي محفوظ ولن يتغيّر'
            : `🌐 تم تحديد موقعك التقريبي (${displayCity}) — وموقع GPS الموبايل يتزامن تلقائياً`
        );
        refineCityName(fix, route);
        return true;
      } catch {
        return false;
      }
    };

    if (!navigator.geolocation) {
      p.setIsDetectingGps(true);
      const ok = !isMobileClient ? await tryIpGeolocationFallback() : false;
      p.setIsDetectingGps(false);
      if (!ok) p.showToast('📱 افتح التطبيق على الموبايل لتحديث GPS وسيتزامن الموقع تلقائياً للكمبيوتر');
      return;
    }

    p.setIsDetectingGps(true);
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          timeout: isMobileClient ? 12000 : 6000,
          maximumAge: 0,
          enableHighAccuracy: isMobileClient,
        });
      });
      const lat = Math.round(pos.coords.latitude * 10000) / 10000;
      const lng = Math.round(pos.coords.longitude * 10000) / 10000;
      const offlineCityName = resolveOfflineCityName(lat, lng, browserTz);
      lastCoordsRef.current = { lat, lng };
      const fix: GpsFix = { lat, lng, cityName: offlineCityName, timeZone: browserTz };
      const route = applyFix(fix, isMobileClient);
      p.setLocationResolutionState('gps_locked');
      p.showToast(
        route === 'skip'
          ? '✈️ وضع السفر مفعّل — موقعك الأساسي محفوظ ولن يتغيّر'
          : isMobileClient
            ? `📍 تم تحديد موقعك بالـ GPS (${offlineCityName}) ومزامنته تلقائياً للكمبيوتر ✓`
            : `📍 تم تحديد موقعك بالـ GPS وحساب المواقيت بدقة: ${offlineCityName}`
      );
      refineCityName(fix, route);
    } catch (err: unknown) {
      if (!isMobileClient) {
        const ipOk = await tryIpGeolocationFallback();
        if (ipOk) return;
        p.showToast('📱 الكمبيوتر لا يملك GPS مباشر — سيتبع تلقائياً آخر موقع GPS من موبايلك');
        return;
      }
      const geoErr = err as { code?: number } | null;
      p.showToast(
        geoErr?.code === 1
          ? '⚠️ يرجى السماح بصلاحية الموقع (GPS) من إعدادات التطبيق على الموبايل لتحديد مدينتك الفعلية.'
          : 'تعذر التقاط إشارة GPS حالياً — تأكد من تفعيل الموقع (Location) على الموبايل.'
      );
    } finally {
      p.setIsDetectingGps(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.showToast]);

  useEffect(() => {
    if (!p.lifeProfile.autoLocationSync) return;
    if (!detectIsMobileDeviceClient()) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;

    let watchId: number | null = null;
    const startWatch = () => {
      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          const lat = Math.round(pos.coords.latitude * 10000) / 10000;
          const lng = Math.round(pos.coords.longitude * 10000) / 10000;
          const prevCoords = lastCoordsRef.current;
          const movedKm = haversineDistanceKm(
            { id: 'prev', nameAr: '', nameEn: '', lat: prevCoords.lat, lng: prevCoords.lng, tzOffsetHours: 2 },
            { id: 'curr', nameAr: '', nameEn: '', lat, lng, tzOffsetHours: 2 }
          );
          if (movedKm < 5) return;
          const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Cairo';
          const cityName = resolveOfflineCityName(lat, lng, browserTz);
          lastCoordsRef.current = { lat, lng };
          const fix: GpsFix = { lat, lng, cityName, timeZone: browserTz };
          const route = applyFix(fix, true);
          if (route === 'skip') return;
          p.showToast(`📍 تم رصد انتقالك تلقائياً (${Math.round(movedKm)} كم) وتحديث المواقيت أوفلاين: ${cityName}`);
          refineCityName(fix, route);
        },
        () => {},
        { enableHighAccuracy: false, maximumAge: 180_000, timeout: 12_000 }
      );
    };

    if (navigator.permissions?.query) {
      navigator.permissions.query({ name: 'geolocation' }).then((perm) => {
        if (perm.state === 'granted') startWatch();
      }).catch(() => {});
    }
    return () => { if (watchId !== null) navigator.geolocation.clearWatch(watchId); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.lifeProfile.autoLocationSync, p.showToast]);

  const autoSyncedTzRef = useRef<string | null>(null);
  useEffect(() => {
    if (!p.lifeProfile.autoLocationSync || !detectIsMobileDeviceClient()) return;
    const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!browserTz || browserTz === p.lifeProfile.currentTimeZone || autoSyncedTzRef.current === browserTz) return;
    autoSyncedTzRef.current = browserTz;

    // While travelling a bare time zone never rewrites home; only a real GPS fix moves the trip location.
    const travelling = p.travelStateRef.current.active;
    const tzPreset = travelling ? undefined : PRESET_LOCATIONS.find((l) => l.timeZone === browserTz);
    if (tzPreset) {
      p.updateLifeProfileLocal((prev) =>
        sanitizeLifeProfile({ ...prev, currentCityName: tzPreset.nameAr, currentTimeZone: browserTz, currentLat: tzPreset.lat, currentLng: tzPreset.lng })
      );
      p.showToast(`🌍 تم اكتشاف منطقة زمنية جديدة (${tzPreset.nameAr}) وتحديث المواقيت والنوم تلقائياً`);
      return;
    }

    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      navigator.permissions.query({ name: 'geolocation' }).then((perm) => {
        if (perm.state === 'granted') {
          void handleDetectGpsLocation();
        } else if (!travelling) {
          p.updateLifeProfileLocal((prev) =>
            sanitizeLifeProfile({
              ...prev,
              currentCityName: browserTz.split('/').pop()?.replace(/_/g, ' ') || prev.currentCityName,
              currentTimeZone: browserTz,
            })
          );
        }
      }).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.lifeProfile.autoLocationSync, p.lifeProfile.currentTimeZone, handleDetectGpsLocation, p.showToast]);

  const gpsFirstAttemptedRef = useRef<boolean>(false);
  useEffect(() => {
    if (gpsFirstAttemptedRef.current) return;
    gpsFirstAttemptedRef.current = true;

    if (!detectIsMobileDeviceClient()) {
      p.setLocationResolutionState('gps_locked');
      return;
    }
    p.setLocationResolutionState('resolving_gps');

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      p.setLocationResolutionState('timezone_fallback');
      return;
    }

    let settled = false;
    const hardTimeoutId = window.setTimeout(() => {
      if (!settled) { settled = true; p.setLocationResolutionState('timezone_fallback'); }
    }, 7500);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(hardTimeoutId);
        const lat = Math.round(pos.coords.latitude * 10000) / 10000;
        const lng = Math.round(pos.coords.longitude * 10000) / 10000;
        const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone || p.lifeProfile.currentTimeZone || 'Africa/Cairo';
        const offlineCityName = resolveOfflineCityName(lat, lng, browserTz);
        lastCoordsRef.current = { lat, lng };
        const fix: GpsFix = { lat, lng, cityName: offlineCityName, timeZone: browserTz };
        const route = applyFix(fix, true);
        p.setLocationResolutionState('gps_locked');
        refineCityName(fix, route);
      },
      () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(hardTimeoutId);
        p.setLocationResolutionState('timezone_fallback');
      },
      { enableHighAccuracy: true, maximumAge: 60_000, timeout: 7000 }
    );
    return () => window.clearTimeout(hardTimeoutId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.needsAuth, p.lifeProfile.currentTimeZone]);

  return { lastCoordsRef, handleDetectGpsLocation, gpsFirstAttemptedRef };
}
