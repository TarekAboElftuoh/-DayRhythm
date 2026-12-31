import { useEffect, useRef, useState } from 'react';
import type { GeoLocation, WeatherHydrationInfo } from '../types/dayrhythm';
import { fetchOpenMeteoWeather, loadCachedWeather } from '../engines/weatherEngine';

const placeOf = ({ lat, lng }: Pick<GeoLocation, 'lat' | 'lng'>) => [lat.toFixed(2), lng.toFixed(2)] as const;

/** Weather of the active place only: another city's sky must never size today's sun session. */
export function usePlaceWeather(
  location: Pick<GeoLocation, 'lat' | 'lng'>,
  todayIso: string,
  needsAuth: boolean
): WeatherHydrationInfo | null {
  const { lat, lng } = location;
  const place = placeOf(location).join(',');
  const [weather, setWeather] = useState(() => ({ place, info: loadCachedWeather(undefined, ...placeOf(location)) }));

  const dayRef = useRef('');
  useEffect(() => {
    if (needsAuth) return;
    let cancelled = false;
    // A new date must not reuse yesterday's cached max temperature.
    const forceRefresh = dayRef.current !== '' && dayRef.current !== todayIso;
    dayRef.current = todayIso;
    void fetchOpenMeteoWeather(lat, lng, { forceRefresh, todayIso }).then((info) => {
      if (!cancelled && info) setWeather({ place, info });
    });
    return () => { cancelled = true; };
  }, [needsAuth, lat, lng, place, todayIso]);

  return weather.place === place ? weather.info : null;
}
