/** Core live-snapshot slices built from the chat payload. Feature modules may add more via registerSnapshotSlice. */
import { DEFAULT_TZ, getNowMinutesInTimeZone } from '../engines/prayerEngine';
import { resolveDailyFasting } from '../engines/rhythm/dailyFasting';
import { prayersForDay } from '../engines/rhythm/dayContext';
import { isTravelActiveOn } from '../engines/schedule/travelPause';
import { registerSnapshotSlice, type SnapshotContext } from './liveSnapshot';
import { currentWater } from './localReadState';
import { pendingMedDoses } from './snapshotMeds';

const hhmm = (min: number) =>
  `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(Math.round(min) % 60).padStart(2, '0')}`;

const tripOf = (c: SnapshotContext) => {
  const travel = c.payload.settingsSnapshot?.travelState;
  return travel && isTravelActiveOn(travel, c.todayIso) ? travel.location : undefined;
};
const tzOf = (c: SnapshotContext) => c.payload.localReadState?.day?.timeZone || tripOf(c)?.timeZone ||
  c.payload.settingsSnapshot?.lifeProfile?.currentTimeZone || DEFAULT_TZ;

function localParts(date: Date, tz: string): { hm: string; weekday: number } {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false, weekday: 'short' });
  const p = Object.fromEntries(f.formatToParts(date).map((x) => [x.type, x.value]));
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(String(p.weekday));
  return { hm: `${p.hour}:${p.minute}`, weekday: wd < 0 ? date.getDay() : wd };
}

function hmToMin(hm: string): number {
  const [h, m] = hm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

registerSnapshotSlice('time', (c) => ({ date: c.todayIso, now: localParts(c.now, tzOf(c)).hm, tz: tzOf(c) }), 0);

registerSnapshotSlice('location', (c) => {
  const travel = c.payload.settingsSnapshot?.travelState;
  // The shown day already knows where it is; without one, a trip counts until its return date.
  const away = travel?.active ? c.payload.localReadState?.day?.location.nameAr ?? tripOf(c)?.nameAr : undefined;
  if (away) return { city: away };
  const lp = c.payload.settingsSnapshot?.lifeProfile;
  // Prayer times are already computed, so the model never needs coordinates.
  return lp?.currentCityName ? { city: lp.currentCityName } : undefined;
}, 1);

registerSnapshotSlice('prayers', (c) => {
  const lp = c.payload.settingsSnapshot?.lifeProfile;
  if (!lp) return undefined;
  const loc = tripOf(c) ?? { id: 'active', nameAr: lp.currentCityName, nameEn: lp.currentCityName, lat: lp.currentLat, lng: lp.currentLng, tzOffsetHours: 2, timeZone: tzOf(c) };
  const nowMin = hmToMin(localParts(c.now, tzOf(c)).hm);
  const list = c.payload.localReadState?.day?.prayers ?? prayersForDay(loc, c.todayIso, tzOf(c), lp.adhanLeadMinutes);
  const next = list.find((p) => p.id !== 'sunrise' && p.adhanMinutes > nowMin);
  return { adhan: Object.fromEntries(list.map((p) => [p.id, hhmm(p.adhanMinutes)])), next: next?.id };
}, 2);

registerSnapshotSlice('fasting', (c) => {
  // The plan knows Ramadan, today's override and Arafah/Ashura; the weekday list does not.
  const plan = c.payload.localReadState?.day?.plan;
  if (plan) return { today: plan.isFastingToday, tomorrow: plan.isFastingTomorrow };
  const lp = c.payload.settingsSnapshot?.lifeProfile;
  if (!Array.isArray(lp?.fastingDays)) return undefined;
  const weekday = new Date(`${c.todayIso}T12:00:00Z`).getUTCDay();
  const tomorrowIso = new Date(Date.parse(`${c.todayIso}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const { isFastingToday, isFastingTomorrow } = resolveDailyFasting(lp, {
    todayWeekday: weekday, tomorrowWeekday: (weekday + 1) % 7, todayIso: c.todayIso, tomorrowIso, timeZone: tzOf(c),
    fastingOverride: c.payload.settingsSnapshot?.fastingOverride,
  });
  return { today: isFastingToday, tomorrow: isFastingTomorrow };
}, 3);

registerSnapshotSlice('meds', (c) => {
  const { weekday, hm } = localParts(c.now, tzOf(c));
  return pendingMedDoses(c, weekday, hmToMin(hm));
}, 4);

registerSnapshotSlice('sun', (c) =>
  (c.payload.habits ?? [])
    .filter((h) => h.status === 'active' && String(h.anchor).toLowerCase().includes('sun'))
    .map((h) => ({ id: h.id, t: h.title.slice(0, 24), at: h.resolvedTimeLabel, done: Boolean(h.completedToday) }))
, 5);

// Avoid duplicating full habits/events/tasks arrays already summarized in the prompt or available via read tools.
registerSnapshotSlice('counts', (c) => {
  const from = c.now.getTime();
  const upcomingEvents = (c.payload.calendarEvents ?? []).filter((e) => {
    const en = new Date(e.end || e.start).getTime();
    return Number.isNaN(en) || en >= from;
  }).length;
  const openTasks = (c.payload.tasks ?? []).filter((t) => t.status !== 'completed').length;
  const activeHabits = (c.payload.habits ?? []).filter((h) => h.status === 'active').length;
  return upcomingEvents || openTasks || activeHabits ? { upcomingEvents, openTasks, activeHabits } : undefined;
}, 6);

registerSnapshotSlice('weather', ({ payload, now }) => {
  const day = payload.localReadState?.day;
  const weather = day?.weather;
  if (!day || !weather) return undefined;
  const hour = Math.floor(getNowMinutesInTimeZone(day.timeZone, now) / 60);
  const point = weather.hourly?.find((item) => item.hour === hour);
  return {
    tempC: weather.currentTempC,
    ...(point?.uvIndex != null && { uvIndex: point.uvIndex }),
    ...(point?.cloudCover != null && { cloudCover: point.cloudCover }),
  };
}, 5);

registerSnapshotSlice('water', ({ payload, now }) => {
  const day = payload.localReadState?.day;
  return day && currentWater(day, now);
}, 5);

registerSnapshotSlice('sync', ({ payload }) => {
  const sync = payload.localReadState?.day?.sync;
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  const status = sync?.status === 'revoked' ? 'revoked' : offline ? 'offline' : sync?.status ?? 'online';
  return {
    status,
    ...(sync?.lastSyncedAt && { lastSyncedAt: sync.lastSyncedAt }),
    ...(sync?.pendingQueueCount && { pendingQueueCount: sync.pendingQueueCount }),
  };
}, 5);

// Runtime tools need these keys even on turns that carry no read tools.
registerSnapshotSlice('activeAlert', ({ payload }) => payload.localReadState?.day?.runtime?.activeAlert, 1);
