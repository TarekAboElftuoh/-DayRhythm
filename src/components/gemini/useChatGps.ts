import type { Dispatch, SetStateAction } from 'react';
import type { GeoLocation } from '../../types/dayrhythm';

export interface UseChatGpsParams {
  activeLocation: GeoLocation;
  userCoords: { lat: number; lng: number };
  setUserCoords: Dispatch<SetStateAction<{ lat: number; lng: number }>>;
  setGpsStatus: Dispatch<SetStateAction<string>>;
}

export function useChatGps({
  activeLocation,
  userCoords,
  setUserCoords,
  setGpsStatus,
}: UseChatGpsParams) {
  const requestBrowserGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatus(`المتصفح لا يدعم تحديد الموقع — استخدام ${activeLocation.nameAr}`);
      return;
    }
    setGpsStatus('جارٍ تحديد الموقع');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setUserCoords({ lat, lng });
        setGpsStatus(`الموقع المباشر (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
      },
      () => {
        setUserCoords({ lat: activeLocation.lat, lng: activeLocation.lng });
        setGpsStatus(`${activeLocation.nameAr} (احتياطي)`);
      },
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 5000 }
    );
  };

  const resolveFreshGpsCoords = async (): Promise<{ lat: number; lng: number }> => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return userCoords;
    try {
      const pos = await new Promise<GeolocationPosition>((res, rej) =>
        navigator.geolocation.getCurrentPosition(res, rej, {
          enableHighAccuracy: true,
          maximumAge: 15000,
          timeout: 5000,
        })
      );
      const fresh = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      setUserCoords(fresh);
      setGpsStatus(`الموقع المباشر (${fresh.lat.toFixed(4)}, ${fresh.lng.toFixed(4)})`);
      return fresh;
    } catch {
      return userCoords;
    }
  };

  return { requestBrowserGps, resolveFreshGpsCoords };
}
