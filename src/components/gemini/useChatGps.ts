import type { Dispatch, SetStateAction } from 'react';
import type { GeoLocation } from '../../types/dayrhythm';

export const GPS_FRESH_TIMEOUT_MS = 6_000;

export interface UseChatGpsParams {
  activeLocation: GeoLocation;
  userCoords: { lat: number; lng: number };
  setUserCoords: Dispatch<SetStateAction<{ lat: number; lng: number }>>;
  setGpsStatus: Dispatch<SetStateAction<string>>;
}

function toAbortError(signal: AbortSignal): DOMException {
  if (signal.reason instanceof DOMException && signal.reason.name === 'AbortError') {
    return signal.reason;
  }
  return new DOMException('Aborted', 'AbortError');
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

  const resolveFreshGpsCoords = async (
    signal?: AbortSignal
  ): Promise<{ lat: number; lng: number }> => {
    if (signal?.aborted) throw toAbortError(signal);
    if (typeof navigator === 'undefined' || !navigator.geolocation) return userCoords;

    return new Promise<{ lat: number; lng: number }>((resolve, reject) => {
      let settled = false;

      const cleanup = () => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
      };

      const onAbort = () => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(toAbortError(signal!));
      };

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(userCoords);
      }, GPS_FRESH_TIMEOUT_MS);

      signal?.addEventListener('abort', onAbort, { once: true });

      try {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            if (settled) return;
            settled = true;
            cleanup();
            const fresh = { lat: pos.coords.latitude, lng: pos.coords.longitude };
            setUserCoords(fresh);
            setGpsStatus(`الموقع المباشر (${fresh.lat.toFixed(4)}, ${fresh.lng.toFixed(4)})`);
            resolve(fresh);
          },
          () => {
            if (settled) return;
            settled = true;
            cleanup();
            resolve(userCoords);
          },
          { enableHighAccuracy: true, maximumAge: 15000, timeout: 5000 }
        );
      } catch {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(userCoords);
      }
    });
  };

  return { requestBrowserGps, resolveFreshGpsCoords };
}
