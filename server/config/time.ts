/** A client-sent IANA zone, or UTC when it is missing or unknown. */
export function safeTimeZone(value: unknown): string {
  if (typeof value === 'string' && /^[A-Za-z]/.test(value)) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: value });
      return value;
    } catch {
      // unknown zone name
    }
  }
  return 'UTC';
}

/** Explicit zone (header-filled), else the trip zone, else the profile zone in the payload. */
export function payloadTimeZone(payload?: {
  timeZone?: unknown;
  settingsSnapshot?: {
    lifeProfile?: { currentTimeZone?: string };
    travelState?: { active?: boolean; location?: { timeZone?: string } };
  };
}): string {
  const travel = payload?.settingsSnapshot?.travelState;
  return safeTimeZone(
    payload?.timeZone || (travel?.active && travel.location?.timeZone) || payload?.settingsSnapshot?.lifeProfile?.currentTimeZone
  );
}

export const TIME_ZONE_HEADER = 'x-time-zone';

export function getTodayIso(timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

export function getNowTime12(timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());
  const hhRaw = Number(parts.find((p) => p.type === 'hour')?.value ?? '9');
  const hh = hhRaw === 24 ? 0 : hhRaw;
  const mm = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  const period = hh >= 12 ? 'م' : 'ص';
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${String(h12).padStart(2, '0')}:${String(mm).padStart(2, '0')} ${period}`;
}

export function formatServerIsoTo12h(isoStr: string | undefined, timeZone: string): string {
  if (!isoStr) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoStr)) {
    return `${isoStr} (طوال اليوم)`;
  }
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return isoStr;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const mo = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  const hhRaw = Number(parts.find((p) => p.type === 'hour')?.value ?? '9');
  const hh = hhRaw === 24 ? 0 : hhRaw;
  const mm = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  const period = hh >= 12 ? 'م' : 'ص';
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${y}-${mo}-${day} ${String(h12).padStart(2, '0')}:${String(mm).padStart(2, '0')} ${period}`;
}

/** UTC offset of `timeZone` at `instant`, as +HH:MM. */
function offsetAt(instant: Date, timeZone: string): string {
  const name = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'shortOffset' })
    .formatToParts(instant)
    .find((p) => p.type === 'timeZoneName')?.value;
  const match = name?.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/);
  return match ? `${match[1]}${match[2].padStart(2, '0')}:${match[3] ?? '00'}` : '+00:00';
}

export function computeEventRange(
  timeZone: string,
  dateIso?: string,
  startTime24?: string,
  durationMinutes?: number
): { startDateTime: string; endDateTime: string } {
  const baseDate = dateIso && /^\d{4}-\d{2}-\d{2}$/.test(dateIso) ? dateIso : getTodayIso(timeZone);
  const timeMatch = startTime24?.match(/^(\d{1,2}):(\d{2})$/);
  const hh = timeMatch ? Math.min(23, Math.max(0, Number(timeMatch[1]))) : 9;
  const mm = timeMatch ? Math.min(59, Math.max(0, Number(timeMatch[2]))) : 0;
  const duration = durationMinutes === 0 ? 1 : (durationMinutes && durationMinutes > 0 ? Math.round(durationMinutes) : 5);

  const local = `${baseDate}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00`;
  // Second pass so a DST change between the guess and the real instant is honored.
  const guess = offsetAt(new Date(`${local}Z`), timeZone);
  const startStr = `${local}${offsetAt(new Date(`${local}${guess}`), timeZone)}`;
  const end = new Date(new Date(startStr).getTime() + duration * 60_000);

  // Format end in the zone's wall-clock with its offset
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(end);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  const endStr = `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}:00${offsetAt(end, timeZone)}`;

  return { startDateTime: startStr, endDateTime: endStr };
}
