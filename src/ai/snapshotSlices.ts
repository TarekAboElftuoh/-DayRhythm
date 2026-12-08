/** Core live-snapshot slices built from the chat payload. Feature modules may add more via registerSnapshotSlice. */
import { calculateEgyptianPrayerTimes, getNowMinutesInTimeZone } from '../engines/prayerEngine';
import { registerSnapshotSlice, type SnapshotContext } from './liveSnapshot';
import { currentWater } from './localReadState';

const hhmm = (min: number) =>
  `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(Math.round(min) % 60).padStart(2, '0')}`;

const tzOf = (c: SnapshotContext) => c.payload.settingsSnapshot?.lifeProfile?.currentTimeZone || 'Africa/Cairo';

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
  const lp = c.payload.settingsSnapshot?.lifeProfile;
  return lp ? { city: lp.currentCityName, lat: lp.currentLat, lng: lp.currentLng } : undefined;
}, 1);

registerSnapshotSlice('prayers', (c) => {
  const lp = c.payload.settingsSnapshot?.lifeProfile;
  if (!lp) return undefined;
  const loc = { id: 'active', nameAr: lp.currentCityName, nameEn: lp.currentCityName, lat: lp.currentLat, lng: lp.currentLng, tzOffsetHours: 2, timeZone: tzOf(c) };
  const nowMin = hmToMin(localParts(c.now, tzOf(c)).hm);
  const list = calculateEgyptianPrayerTimes(loc, c.now, lp.adhanLeadMinutes);
  const next = list.find((p) => p.id !== 'sunrise' && p.adhanMinutes > nowMin);
  return { adhan: Object.fromEntries(list.map((p) => [p.id, hhmm(p.adhanMinutes)])), next: next?.id };
}, 2);

registerSnapshotSlice('fasting', (c) => {
  const days = c.payload.settingsSnapshot?.lifeProfile?.fastingDays;
  if (!Array.isArray(days)) return undefined;
  const wd = localParts(c.now, tzOf(c)).weekday;
  return { today: days.includes(wd), tomorrow: days.includes((wd + 1) % 7) };
}, 3);

registerSnapshotSlice('meds', (c) => {
  const wd = localParts(c.now, tzOf(c)).weekday;
  const nowMin = hmToMin(localParts(c.now, tzOf(c)).hm);
  return (c.payload.medications ?? [])
    .filter((m) => !m.takenToday && (!m.daysOfWeek?.length || m.daysOfWeek.includes(wd)))
    .map((m) => {
      const times = m.times24?.length ? m.times24 : m.time24 ? [m.time24] : [];
      const taken = new Set(m.takenDosesToday ?? []);
      const pending = times.filter((t) => !taken.has(t));
      return { id: m.id, name: m.name, due: pending, late: pending.some((t) => hmToMin(t) < nowMin) };
    })
    .filter((m) => m.due.length > 0)
    .slice(0, 12);
}, 4);

registerSnapshotSlice('sun', (c) =>
  (c.payload.habits ?? [])
    .filter((h) => h.status === 'active' && String(h.anchor).toLowerCase().includes('sun'))
    .map((h) => ({ id: h.id, title: h.title, at: h.resolvedTimeLabel, done: Boolean(h.completedToday), blocked: h.skippedReasonAr }))
, 5);

registerSnapshotSlice('habits', (c) =>
  (c.payload.habits ?? [])
    .filter((h) => h.status === 'active' && !String(h.anchor).toLowerCase().includes('sun'))
    .slice(0, 12)
    .map((h) => ({ id: h.id, title: h.title, at: h.resolvedTimeLabel, done: Boolean(h.completedToday), blocked: h.skippedReasonAr }))
, 6);

registerSnapshotSlice('next24h', (c) => {
  const from = c.now.getTime();
  const to = from + 24 * 3600_000;
  return (c.payload.calendarEvents ?? [])
    .map((e) => ({ e, s: new Date(e.start).getTime(), en: new Date(e.end || e.start).getTime() }))
    .filter((x) => !Number.isNaN(x.s) && x.en >= from && x.s <= to)
    .sort((a, b) => a.s - b.s)
    .slice(0, 20)
    .map(({ e }) => ({ id: e.id, t: e.summary.slice(0, 40), s: e.start.slice(0, 16), e: e.end?.slice(11, 16) }));
}, 7);

registerSnapshotSlice('tasks', (c) =>
  (c.payload.tasks ?? []).filter((t) => t.status !== 'completed').slice(0, 10).map((t) => ({ id: t.id, t: t.title.slice(0, 40), due: t.due?.slice(0, 10) }))
, 8);

registerSnapshotSlice('weather', ({ payload, now }) => {
  const day = payload.localReadState?.day;
  const weather = day?.weather;
  if (!day || !weather) return undefined;
  const hour = Math.floor(getNowMinutesInTimeZone(day.timeZone, now) / 60);
  const point = weather.hourly?.find((item) => item.hour === hour);
  return { tempC: weather.currentTempC, uvIndex: point?.uvIndex ?? null, cloudCover: point?.cloudCover ?? null };
}, 5);

registerSnapshotSlice('water', ({ payload, now }) => {
  const day = payload.localReadState?.day;
  return day && currentWater(day, now);
}, 5);

registerSnapshotSlice('sync', ({ payload }) => {
  const sync = payload.localReadState?.day?.sync;
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  return {
    status: sync?.status === 'revoked' ? 'revoked' : offline ? 'offline' : sync?.status ?? 'online',
    lastSyncedAt: sync?.lastSyncedAt ?? null,
    pendingQueueCount: sync?.pendingQueueCount ?? 0,
  };
}, 5);
