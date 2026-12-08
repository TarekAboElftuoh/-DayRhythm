import {
  DailyWeatherPoint,
  HourlyWeatherPoint,
  WeatherHydrationInfo,
} from '../types/dayrhythm';

const WEATHER_CACHE_KEY = 'dayrhythm_weather_v2';
const FRESH_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
const OFFLINE_USABLE_TTL_MS = 8 * 24 * 60 * 60 * 1000; // 8 days
export const HEAT_EXCEEDANCE_TEMP_C = 32;

interface CachedWeatherRecord {
  latKey: string;
  lngKey: string;
  data: WeatherHydrationInfo;
  hourlyByDate?: Record<string, HourlyWeatherPoint[]>;
  dailyByDate?: Record<string, DailyWeatherPoint>;
}

function currentLocalDateIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function resolveCachedWeather(record: CachedWeatherRecord, todayIso: string): WeatherHydrationInfo {
  const dailyByDate = record.dailyByDate ?? {};
  const todayDaily = dailyByDate[todayIso];
  const fetchedDateIso = record.data.fetchedAtIso.slice(0, 10);
  const hourly = record.hourlyByDate
    ? (record.hourlyByDate[todayIso] ?? [])
    : (fetchedDateIso === todayIso ? (record.data.hourly ?? []) : []);
  const pastSeven = Object.values(dailyByDate)
    .filter((d) => d.dateIso <= todayIso)
    .sort((a, b) => a.dateIso.localeCompare(b.dateIso))
    .slice(-7);
  const dailyMaxTemps = pastSeven.length > 0 ? pastSeven : record.data.dailyMaxTemps;
  const maxTempC = todayDaily ? todayDaily.maxTempC : record.data.maxTempC;
  const { heatBonusMl, heatNoteAr } = computeHeatHydrationBonusMl(maxTempC);
  const currentHour = new Date().getHours();
  const hourPt = hourly.find((h) => h.hour === currentHour);
  const currentTempC = fetchedDateIso === todayIso ? record.data.currentTempC : (hourPt?.tempC ?? maxTempC);
  return {
    ...record.data,
    currentTempC,
    maxTempC,
    heatBonusMl,
    heatNoteAr,
    dailyMaxTemps,
    hourly,
  };
}

function weatherCodeToMeta(code: number): { labelAr: string; icon: string } {
  if (code === 0) return { labelAr: 'سماء صافية', icon: '☀️' };
  if (code === 1 || code === 2) return { labelAr: 'غائم جزئياً', icon: '🌤️' };
  if (code === 3) return { labelAr: 'غائم', icon: '☁️' };
  if (code === 45 || code === 48) return { labelAr: 'ضباب خفيف', icon: '🌫️' };
  if (code >= 51 && code <= 67) return { labelAr: 'أمطار خفيفة', icon: '🌦️' };
  if (code >= 71 && code <= 77) return { labelAr: 'ثلوج', icon: '❄️' };
  if (code >= 80 && code <= 82) return { labelAr: 'زخات مطر', icon: '🌧️' };
  if (code >= 95) return { labelAr: 'عواصف رعدية', icon: '⛈️' };
  return { labelAr: 'طقس معتدل', icon: '🌡️' };
}

function computeHeatHydrationBonusMl(maxTempC: number): {
  heatBonusMl: number;
  heatNoteAr: string;
} {
  if (maxTempC >= 38) {
    return {
      heatBonusMl: 500,
      heatNoteAr: 'حر شديد اليوم — إضافة +500 مل تلقائياً',
    };
  }
  if (maxTempC >= 35) {
    return {
      heatBonusMl: 450,
      heatNoteAr: 'طقس حار اليوم — إضافة +450 مل تلقائياً',
    };
  }
  if (maxTempC >= 32) {
    return {
      heatBonusMl: 300,
      heatNoteAr: 'حرارة مرتفعة — إضافة +300 مل تلقائياً',
    };
  }
  return {
    heatBonusMl: 0,
    heatNoteAr: 'طقس معتدل — لا حاجة لزيادة إضافية',
  };
}

export function loadCachedWeather(
  todayIso: string = currentLocalDateIso(),
  latKey?: string,
  lngKey?: string
): WeatherHydrationInfo | null {
  try {
    const raw = localStorage.getItem(WEATHER_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedWeatherRecord;
    if (latKey && lngKey && (parsed?.latKey !== latKey || parsed?.lngKey !== lngKey)) return null;
    if (parsed?.data && typeof parsed.data.maxTempC === 'number' && parsed.data.fetchedAtIso) {
      const ageMs = Date.now() - new Date(parsed.data.fetchedAtIso).getTime();
      if (ageMs >= 0 && ageMs < OFFLINE_USABLE_TTL_MS) {
        return resolveCachedWeather(parsed, todayIso);
      }
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export async function fetchOpenMeteoWeather(
  lat: number,
  lng: number,
  options?: { forceRefresh?: boolean; todayIso?: string }
): Promise<WeatherHydrationInfo | null> {
  const latKey = lat.toFixed(2);
  const lngKey = lng.toFixed(2);
  const targetTodayIso = options?.todayIso || currentLocalDateIso();

  try {
    const raw = localStorage.getItem(WEATHER_CACHE_KEY);
    if (raw && !options?.forceRefresh) {
      const parsed = JSON.parse(raw) as CachedWeatherRecord;
      if (
        parsed?.latKey === latKey &&
        parsed?.lngKey === lngKey &&
        parsed?.data?.fetchedAtIso &&
        parsed.hourlyByDate?.[targetTodayIso]
      ) {
        const ageMs = Date.now() - new Date(parsed.data.fetchedAtIso).getTime();
        if (ageMs >= 0 && ageMs < FRESH_CACHE_TTL_MS) {
          return resolveCachedWeather(parsed, targetTodayIso);
        }
      }
    }
  } catch {
    // ignore cache parse errors
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return loadCachedWeather(targetTodayIso, latKey, lngKey);
  }

  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(
      lat.toFixed(4)
    )}&longitude=${encodeURIComponent(
      lng.toFixed(4)
    )}&current=temperature_2m,weather_code&hourly=cloud_cover,uv_index,temperature_2m&daily=temperature_2m_max&timezone=auto&past_days=6&forecast_days=8`;

    const res = await fetch(url);
    if (!res.ok) {
      return loadCachedWeather(targetTodayIso, latKey, lngKey);
    }
    const json = (await res.json()) as {
      current?: { temperature_2m?: number; weather_code?: number };
      daily?: { time?: string[]; temperature_2m_max?: number[] };
      hourly?: {
        time?: string[];
        cloud_cover?: number[];
        uv_index?: number[];
        temperature_2m?: number[];
      };
    };

    const currentTempC = Math.round(Number(json.current?.temperature_2m ?? 25));
    const dailyTimes = Array.isArray(json.daily?.time) ? json.daily.time : [];
    const dailyTemps = Array.isArray(json.daily?.temperature_2m_max)
      ? json.daily.temperature_2m_max
      : [];

    const dailyByDate: Record<string, DailyWeatherPoint> = {};
    dailyTimes.forEach((dateIso, idx) => {
      if (!dateIso) return;
      const rawTemp = dailyTemps[idx];
      const tempC =
        typeof rawTemp === 'number' && Number.isFinite(rawTemp)
          ? Math.round(rawTemp)
          : currentTempC;
      dailyByDate[dateIso] = {
        dateIso,
        maxTempC: tempC,
        heatExceeded: tempC >= HEAT_EXCEEDANCE_TEMP_C,
        heatBonusMl: computeHeatHydrationBonusMl(tempC).heatBonusMl,
      };
    });

    const todayDateIso = dailyByDate[targetTodayIso]
      ? targetTodayIso
      : (dailyTimes[Math.min(6, Math.max(0, dailyTimes.length - 1))] || targetTodayIso);
    const dailyMaxTemps = Object.values(dailyByDate)
      .filter((d) => d.dateIso <= todayDateIso)
      .sort((a, b) => a.dateIso.localeCompare(b.dateIso))
      .slice(-7);

    const hourlyTimes = Array.isArray(json.hourly?.time) ? json.hourly.time : [];
    const hourlyClouds = Array.isArray(json.hourly?.cloud_cover) ? json.hourly.cloud_cover : [];
    const hourlyUvs = Array.isArray(json.hourly?.uv_index) ? json.hourly.uv_index : [];
    const hourlyTemps = Array.isArray(json.hourly?.temperature_2m) ? json.hourly.temperature_2m : [];

    const hourlyByDate: Record<string, HourlyWeatherPoint[]> = {};
    hourlyTimes.forEach((timeIso, idx) => {
      const dateKey = timeIso.slice(0, 10);
      if (!dateKey) return;
      const parsedHour = Number(timeIso.slice(11, 13));
      const hour = Number.isFinite(parsedHour) ? parsedHour : idx % 24;
      const rawCloud = hourlyClouds[idx];
      const rawUv = hourlyUvs[idx];
      const rawTemp = hourlyTemps[idx];
      const pt: HourlyWeatherPoint = {
        hour,
        cloudCover:
          typeof rawCloud === 'number' && Number.isFinite(rawCloud)
            ? Math.max(0, Math.min(100, Math.round(rawCloud)))
            : 0,
        uvIndex:
          typeof rawUv === 'number' && Number.isFinite(rawUv)
            ? Math.max(0, Number(rawUv.toFixed(1)))
            : 0,
        tempC:
          typeof rawTemp === 'number' && Number.isFinite(rawTemp)
            ? Math.round(rawTemp)
            : currentTempC,
      };
      (hourlyByDate[dateKey] ??= []).push(pt);
    });

    const hourly = hourlyByDate[todayDateIso] ?? [];
    const todayMaxFromDaily = dailyByDate[todayDateIso]?.maxTempC ?? currentTempC;
    const maxTempC = Math.round(todayMaxFromDaily);
    const weatherCode = Number(json.current?.weather_code ?? 0);
    const meta = weatherCodeToMeta(weatherCode);
    const { heatBonusMl, heatNoteAr } = computeHeatHydrationBonusMl(maxTempC);

    const info: WeatherHydrationInfo = {
      currentTempC,
      maxTempC,
      weatherCode,
      conditionAr: meta.labelAr,
      icon: meta.icon,
      heatBonusMl,
      heatNoteAr,
      fetchedAtIso: new Date().toISOString(),
      dailyMaxTemps,
      hourly,
    };

    try {
      const record: CachedWeatherRecord = { latKey, lngKey, data: info, hourlyByDate, dailyByDate };
      localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(record));
    } catch {
      // ignore quota errors
    }

    return info;
  } catch {
    return loadCachedWeather(targetTodayIso, latKey, lngKey);
  }
}
