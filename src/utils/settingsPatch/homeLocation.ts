import { findCityByName, nearestCityTimeZone } from '../../engines/prayer/cityLookup';
import { cityForTimeZone } from '../../engines/prayer/zoneCoords';
import { resolveOfflineCityName } from '../../engines/prayerEngine';
import * as H from './helpers';
import type { SettingsValidationCtx } from './helpers';

interface Home {
  name: string;
  lat: number;
  lng: number;
  timeZone: string;
}

const textOf = (raw: unknown, max: number): string => (typeof raw === 'string' ? raw.trim().slice(0, max) : '');

function isTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

/**
 * City, time zone and coordinates describe one place, so they change together: a new city label with the old
 * coordinates, or a new zone over them, gives prayer times that belong to neither. Null = nothing to change.
 */
function resolveHome(ctx: SettingsValidationCtx): Home | null {
  const { currentLat: lat, currentLng: lng } = ctx.sanitizedRaw;
  const now = ctx.currentProfile;
  const city = textOf(ctx.sanitizedRaw.currentCityName, 100);
  const zone = textOf(ctx.sanitizedRaw.currentTimeZone, 64);
  const fail = (message: string): null => {
    ctx.errors.push(message);
    return null;
  };

  if (zone && !isTimeZone(zone)) return fail(`المنطقة الزمنية «${zone}» غير معروفة.`);
  if (lat !== undefined || lng !== undefined) {
    if (!H.isFiniteNumber(lat) || lat < -90 || lat > 90) return fail('خط العرض (Lat) يجب أن يكون بين -90 و90.');
    if (!H.isFiniteNumber(lng) || lng < -180 || lng > 180) return fail('خط الطول (Lng) يجب أن يكون بين -180 و180.');
    const timeZone = zone || nearestCityTimeZone(lat, lng);
    if (!timeZone) return fail('لم أتعرف على المنطقة الزمنية لهذا الموقع. أرسلها مع الإحداثيات.');
    return { name: city || resolveOfflineCityName(lat, lng, timeZone), lat, lng, timeZone };
  }
  if (city && city !== now.currentCityName) {
    const match = findCityByName(city);
    if (!match) return fail(`لم أتعرف على موقع «${city}». حدّث الموقع بنظام GPS أو أرسل الإحداثيات.`);
    return { name: city, lat: match.lat, lng: match.lng, timeZone: zone || match.timeZone };
  }
  if (zone && zone !== now.currentTimeZone) {
    const match = cityForTimeZone(zone);
    if (!match) return fail(`لا أعرف مدينة في منطقة «${zone}». أرسل اسم المدينة أو الإحداثيات.`);
    return { name: match.nameAr, lat: match.lat, lng: match.lng, timeZone: zone };
  }
  return null;
}

export function applyHomeLocation(ctx: SettingsValidationCtx): void {
  const home = resolveHome(ctx);
  if (!home) return;
  const now = ctx.currentProfile;
  const patch = {
    currentCityName: home.name, currentTimeZone: home.timeZone, currentLat: home.lat, currentLng: home.lng,
  };
  Object.assign(ctx.profilePatch, patch);
  Object.assign(ctx.normalizedPatch, patch);
  const diff = (key: string, labelAr: string, beforeDisplay: string, afterDisplay: string) => {
    if (beforeDisplay === afterDisplay) return;
    ctx.diffs.push({ key, labelAr, beforeDisplay, afterDisplay });
    ctx.affectsAlarms = true;
  };
  diff('currentCityName', 'المدينة الحالية', now.currentCityName, home.name);
  diff('currentTimeZone', 'المنطقة الزمنية', now.currentTimeZone, home.timeZone);
  diff('currentCoordinates', 'إحداثيات المواقيت', `${now.currentLat}, ${now.currentLng}`, `${home.lat}, ${home.lng}`);
}
