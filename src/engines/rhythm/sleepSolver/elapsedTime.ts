const MINUTE_MS = 60_000;
const DAY_MIN = 1440;

interface Zone {
  formatter: Intl.DateTimeFormat;
  offsets: Map<number, number>;
}

const zones = new Map<string, Zone>();

export function offsetAt(utcMs: number, timeZone: string): number {
  let zone = zones.get(timeZone);
  if (!zone) {
    const formatter = new Intl.DateTimeFormat('en', { timeZone, timeZoneName: 'longOffset' });
    zone = { formatter, offsets: new Map() };
    zones.set(timeZone, zone);
  }
  const minute = Math.floor(utcMs / MINUTE_MS);
  const cached = zone.offsets.get(minute);
  if (cached !== undefined) return cached;
  const name = zone.formatter.formatToParts(utcMs).find((part) => part.type === 'timeZoneName')?.value;
  const match = name?.match(/^GMT([+-])(\d{2}):(\d{2})(?::(\d{2}))?$/);
  const offset = match ? (match[1] === '-' ? -1 : 1) * (+match[2] * 60 + +match[3] + +(match[4] ?? 0) / 60) : 0;
  if (zone.offsets.size >= 16_384) zone.offsets.clear();
  zone.offsets.set(minute, offset);
  return offset;
}

const nominalMidnight = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

/** Resolve a local minute, including overflow into neighboring calendar days. */
export function wallToUtcMs(iso: string, wallMin: number, timeZone: string): number {
  const wallMs = nominalMidnight(iso) + wallMin * MINUTE_MS;
  const dayMs = DAY_MIN * MINUTE_MS;
  const offsets = new Set([-dayMs, 0, dayMs].map((delta) => offsetAt(wallMs + delta, timeZone)));
  let bestInstant = Infinity;
  let bestShift = Infinity;
  for (const offset of offsets) {
    const instant = wallMs - offset * MINUTE_MS;
    const shift = offsetAt(instant, timeZone) - offset;
    if (shift >= 0 && (shift < bestShift || (shift === bestShift && instant < bestInstant))) {
      bestInstant = instant;
      bestShift = shift;
    }
  }
  return bestInstant;
}

export function utcMsToWall(utcMs: number, timeZone: string): { dateIso: string; wallMin: number } {
  const local = new Date(utcMs + offsetAt(utcMs, timeZone) * MINUTE_MS);
  const dateIso = local.toISOString().slice(0, 10);
  return { dateIso, wallMin: (local.getTime() - nominalMidnight(dateIso)) / MINUTE_MS };
}

interface ClockDay {
  dateIso?: string;
  timeZone?: string;
  utcOffsetMin: number;
}

/** Unwrapped evening wall minutes and real elapsed minutes share the evening's midnight. */
export function nightTimeline(eve: ClockDay, morning: ClockDay) {
  const { dateIso, timeZone } = eve;
  const morningIso = morning.dateIso;
  if (dateIso && timeZone && morningIso && morningIso !== dateIso) {
    const origin = wallToUtcMs(dateIso, 0, timeZone);
    const morningZone = morning.timeZone ?? timeZone;
    const real = (instant: number) => (instant - origin) / MINUTE_MS;
    const instant = (realMin: number) => origin + realMin * MINUTE_MS;
    const wall = (realMin: number) => utcMsToWall(instant(realMin), timeZone);
    return {
      eveReal: (min: number) => real(wallToUtcMs(dateIso, min, timeZone)),
      morningReal: (min: number) => real(wallToUtcMs(morningIso, min, morningZone)),
      eveWall: (min: number) => {
        const local = wall(min);
        return (nominalMidnight(local.dateIso) - nominalMidnight(dateIso)) / MINUTE_MS + local.wallMin;
      },
      morningWall: (min: number) => utcMsToWall(instant(min), morningZone).wallMin,
      dstShift: (start: number, end: number) => offsetAt(instant(end), morningZone) - offsetAt(instant(start), timeZone),
    };
  }
  const shift = morning.utcOffsetMin - eve.utcOffsetMin;
  return {
    eveReal: (min: number) => min,
    morningReal: (min: number) => DAY_MIN + min - shift,
    eveWall: (min: number) => min,
    morningWall: (min: number) => min - DAY_MIN + shift,
    dstShift: () => shift,
  };
}

export function realSpan(eve: ClockDay, bedWallAbs: number, morning: ClockDay, endWall: number, bedRealMin?: number): number {
  const clock = nightTimeline(eve, morning);
  return clock.morningReal(endWall) - (bedRealMin ?? clock.eveReal(bedWallAbs));
}
