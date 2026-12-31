import type {
  TravelDeferrableCategory,
  TravelDurationMode,
  TravelStatePatch,
} from '../../types/dayrhythm';

import * as C from './constants';
import * as H from './helpers';
import type { SettingsValidationCtx } from './helpers';

/** Travel state and the low-energy day: the tail of the daily-modes section. */
export function applyTravelAndLowEnergySection(ctx: SettingsValidationCtx): void {
  if (ctx.sanitizedRaw.travelState !== undefined) {
    if (!H.isPlainRecord(ctx.sanitizedRaw.travelState)) {
      ctx.errors.push('بيانات وضع السفر يجب أن تكون كائناً صالحاً.');
    } else {
      const tRaw = ctx.sanitizedRaw.travelState;
      const tPatch: TravelStatePatch = {};
      if (tRaw.active !== undefined) {
        if (typeof tRaw.active !== 'boolean') {
          ctx.errors.push('حالة تفعيل وضع السفر يجب أن تكون true أو false.');
        } else {
          tPatch.active = tRaw.active;
        }
      }
      if (typeof tRaw.cityName === 'string' && tRaw.cityName.trim()) {
        tPatch.cityName = tRaw.cityName.trim().slice(0, 80);
      }
      if (H.isFiniteNumber(tRaw.lat) && tRaw.lat >= -90 && tRaw.lat <= 90) {
        tPatch.lat = tRaw.lat;
      }
      if (H.isFiniteNumber(tRaw.lng) && tRaw.lng >= -180 && tRaw.lng <= 180) {
        tPatch.lng = tRaw.lng;
      }
      if (typeof tRaw.timeZone === 'string' && tRaw.timeZone.trim()) {
        tPatch.timeZone = tRaw.timeZone.trim().slice(0, 64);
      }
      if (H.isFiniteNumber(tRaw.distanceKm) && tRaw.distanceKm >= 0 && tRaw.distanceKm <= 25000) {
        tPatch.distanceKm = Math.round(tRaw.distanceKm);
      }
      if (typeof tRaw.durationMode === 'string' && C.VALID_TRAVEL_DURATION_MODES.has(tRaw.durationMode)) {
        tPatch.durationMode = tRaw.durationMode as TravelDurationMode;
      }
      if (typeof tRaw.returnDate === 'string' && H.isValidIsoDate(tRaw.returnDate)) {
        tPatch.returnDate = tRaw.returnDate;
      }
      if (Array.isArray(tRaw.deferredCategories)) {
        tPatch.deferredCategories = tRaw.deferredCategories.filter(
          (c): c is TravelDeferrableCategory =>
            typeof c === 'string' && C.VALID_TRAVEL_DEFERRABLE.has(c)
        );
      }
      if (Array.isArray(tRaw.deferredMedIds)) {
        tPatch.deferredMedIds = tRaw.deferredMedIds.filter(
          (id): id is string => typeof id === 'string' && id.trim().length > 0
        );
      }
      if (Object.keys(tPatch).length > 0) {
        ctx.travelStatePatchOut = tPatch;
        ctx.normalizedPatch.travelState = tPatch;
        const prevActive = ctx.context?.travelState?.active ?? false;
        const nextActive = tPatch.active ?? (prevActive || Boolean(tPatch.cityName) || typeof tPatch.lat === 'number');
        ctx.diffs.push({
          key: 'travelState',
          labelAr: 'وضع السفر',
          beforeDisplay: prevActive
            ? `مفعّل (${ctx.context?.travelState?.location.nameAr ?? 'سفر'})`
            : 'متوقف',
          afterDisplay: nextActive
            ? `مفعّل (${tPatch.cityName ?? ctx.context?.travelState?.location.nameAr ?? 'وجهة السفر'})`
            : 'متوقف (العودة للموقع الأساسي)',
        });
        ctx.affectsAlarms = true;
      }
    }
  }

  if (ctx.sanitizedRaw.lowEnergyDateKey !== undefined) {
    const val = ctx.sanitizedRaw.lowEnergyDateKey;
    if (typeof val === 'string' && (val === '' || H.isValidIsoDate(val))) {
      ctx.profilePatch.lowEnergyDateKey = val;
      ctx.normalizedPatch.lowEnergyDateKey = val;
      if (ctx.currentProfile.lowEnergyDateKey !== val) {
        ctx.diffs.push({
          key: 'lowEnergyDateKey',
          labelAr: 'وضع اليوم الهادئ',
          beforeDisplay: ctx.currentProfile.lowEnergyDateKey ? 'مفعّل' : 'عادي',
          afterDisplay: val ? `مفعّل (${val})` : 'عادي',
        });
        ctx.affectsAlarms = true;
      }
    } else {
      ctx.errors.push('تاريخ وضع اليوم الهادئ يجب أن يكون بصيغة YYYY-MM-DD.');
    }
  }
}
