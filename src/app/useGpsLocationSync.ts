import { useCallback, useEffect, useRef } from 'react';
import type React from 'react';
import type { LifeProfile, TravelState } from '../types/dayrhythm';
import {
  DEFAULT_TZ,
  resolveOfflineCityName,
  reverseGeocodeCityName,
} from '../engines/prayerEngine';
import { detectIsMobileDeviceClient } from '../utils/appHelpers/misc';
import { sanitizeLifeProfile } from './sanitizers';
import { recordDeviceLocationFix } from './hydrationMerge';
import { hasSavedPreciseLocation, requestNativePreciseFix, acceptsStartupFix, shouldAcceptFix, wantsStartupFix } from './gpsGuards';
import { fetchIpGeoFix } from './ipGeoFix';
import { useLocationAutoSync } from './useLocationAutoSync';
import { useGpsWatch } from './useGpsWatch';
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
      const next = { currentCityName: fix.cityName, currentTimeZone: fix.timeZone, currentLat: fix.lat, currentLng: fix.lng };
      const locationSource = fix.source ?? 'gps';
      // Only a real fix may outrank the account's profile when it hydrates.
      if (locationSource === 'gps') recordDeviceLocationFix(next);
      p.updateLifeProfileLocal((prev) => sanitizeLifeProfile({ ...prev, ...next, locationSource }));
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
    const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone || DEFAULT_TZ;
    const isMobileClient = detectIsMobileDeviceClient();

    const tryIpGeolocationFallback = async (): Promise<boolean> => {
      const fix = await fetchIpGeoFix(browserTz);
      if (!fix) return false;
      if (hasSavedPreciseLocation(homeRef.current)) {
        p.showToast('📍 أبقينا موقع GPS الدقيق من هاتفك');
        return true;
      }
      lastCoordsRef.current = { lat: fix.lat, lng: fix.lng };
      const route = applyFix(fix, false);
      p.setLocationResolutionState('gps_locked');
      p.showToast(
        route === 'skip'
          ? '✈️ وضع السفر مفعّل — موقعك الأساسي محفوظ'
          : `🌐 موقعك التقريبي: ${fix.cityName}`
      );
      refineCityName(fix, route);
      return true;
    };

    const commit = (lat: number, lng: number, accuracy: number | null): void => {
      const saved = hasSavedPreciseLocation(homeRef.current);
      if (!shouldAcceptFix({ isMobile: isMobileClient, precise: isMobileClient, accuracyM: accuracy, hasSavedPrecise: saved })) {
        p.showToast('📍 إشارة الموقع ضعيفة — أبقينا موقعك المحفوظ');
        return;
      }
      const offlineCityName = resolveOfflineCityName(lat, lng, browserTz);
      lastCoordsRef.current = { lat, lng };
      const fix: GpsFix = { lat, lng, cityName: offlineCityName, timeZone: browserTz };
      const route = applyFix(fix, isMobileClient);
      p.setLocationResolutionState('gps_locked');
      p.showToast(
        route === 'skip'
          ? '✈️ وضع السفر مفعّل — موقعك الأساسي محفوظ'
          : isMobileClient
            ? `📍 تم تحديد موقعك ومزامنته: ${offlineCityName} ✓`
            : `📍 تم تحديد موقعك: ${offlineCityName}`
      );
      refineCityName(fix, route);
    };
    const round4 = (n: number) => Math.round(n * 10000) / 10000;

    if (isMobileClient) {
      p.setIsDetectingGps(true);
      const nat = await requestNativePreciseFix();
      if (nat.status !== 'unavailable') {
        p.setIsDetectingGps(false);
        if (nat.status === 'approximate') {
          p.showToast('📍 فعّل «الموقع الدقيق» — أبقينا موقعك المحفوظ');
        } else {
          commit(round4(nat.lat), round4(nat.lng), nat.accuracy);
        }
        return;
      }
    }

    if (!navigator.geolocation) {
      p.setIsDetectingGps(true);
      const ok = !isMobileClient ? await tryIpGeolocationFallback() : false;
      p.setIsDetectingGps(false);
      if (!ok) p.showToast('📱 حدّث الموقع من الهاتف وسيتزامن تلقائياً');
      return;
    }

    p.setIsDetectingGps(true);
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          timeout: isMobileClient ? 12000 : 6000,
          maximumAge: 0,
          enableHighAccuracy: true,
        });
      });
      commit(round4(pos.coords.latitude), round4(pos.coords.longitude), pos.coords.accuracy);
    } catch (err: unknown) {
      if (!isMobileClient) {
        const ipOk = await tryIpGeolocationFallback();
        if (ipOk) return;
        p.showToast('📱 لا يتوفر GPS — سيُستخدم آخر موقع من هاتفك');
        return;
      }
      const geoErr = err as { code?: number } | null;
      p.showToast(
        geoErr?.code === 1
          ? '⚠️ اسمح بالوصول إلى الموقع من إعدادات التطبيق'
          : 'تعذر التقاط إشارة GPS — تأكد من تفعيل الموقع'
      );
    } finally {
      p.setIsDetectingGps(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.showToast]);

  useGpsWatch({ homeRef, enabled: p.lifeProfile.autoLocationSync, lastCoordsRef, applyFix, refineCityName, showToast: p.showToast });

  useLocationAutoSync({
    lifeProfile: p.lifeProfile, needsAuth: p.needsAuth, travelStateRef: p.travelStateRef,
    applyFix, detectGps: handleDetectGpsLocation, showToast: p.showToast,
  });

  const gpsFirstAttemptedRef = useRef<boolean>(false);
  const gpsLockedRef = useRef<boolean>(false);
  useEffect(() => {
    if (!detectIsMobileDeviceClient()) {
      gpsFirstAttemptedRef.current = true;
      gpsLockedRef.current = true;
      p.setLocationResolutionState('gps_locked');
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      gpsFirstAttemptedRef.current = true;
      return p.setLocationResolutionState('timezone_fallback');
    }

    let hardTimeoutId: number | null = null;
    const attemptFix = () => {
      if (gpsLockedRef.current) return;
      if (!wantsStartupFix(homeRef.current)) return p.setLocationResolutionState('gps_locked');
      p.setLocationResolutionState('resolving_gps');
      let settled = false;
      if (hardTimeoutId !== null) window.clearTimeout(hardTimeoutId);
      hardTimeoutId = window.setTimeout(() => { if (!settled) { settled = true; p.setLocationResolutionState('timezone_fallback'); } }, 7500);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (settled) return;
          settled = true;
          if (hardTimeoutId !== null) window.clearTimeout(hardTimeoutId);
          // A coarse fix never replaces a saved precise home; the watch keeps listening for a better one.
          if (!acceptsStartupFix(homeRef.current, pos.coords.accuracy)) return p.setLocationResolutionState('gps_locked');
          const [lat, lng] = [pos.coords.latitude, pos.coords.longitude].map((n) => Math.round(n * 10000) / 10000);
          const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone || p.lifeProfile.currentTimeZone || DEFAULT_TZ;
          lastCoordsRef.current = { lat, lng };
          const fix: GpsFix = { lat, lng, cityName: resolveOfflineCityName(lat, lng, browserTz), timeZone: browserTz };
          const route = applyFix(fix, true);
          gpsLockedRef.current = true;
          p.setLocationResolutionState('gps_locked');
          refineCityName(fix, route);
        },
        () => {
          if (settled) return;
          settled = true;
          if (hardTimeoutId !== null) window.clearTimeout(hardTimeoutId);
          p.setLocationResolutionState('timezone_fallback');
        },
        { enableHighAccuracy: true, maximumAge: 60_000, timeout: 7000 }
      );
    };
    if (!gpsFirstAttemptedRef.current) { gpsFirstAttemptedRef.current = true; attemptFix(); }
    const onPermissionsChanged = () => attemptFix();
    window.addEventListener('dayrhythm:permissions-changed', onPermissionsChanged);
    return () => {
      if (hardTimeoutId !== null) window.clearTimeout(hardTimeoutId);
      window.removeEventListener('dayrhythm:permissions-changed', onPermissionsChanged);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.needsAuth, p.lifeProfile.currentTimeZone]);

  return { lastCoordsRef, handleDetectGpsLocation, gpsFirstAttemptedRef };
}
