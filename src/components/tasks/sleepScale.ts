import type { AnchorLike } from '../../engines/rhythm/dayTaskTimeline';

export interface SleepSeg { startMin: number; endMin: number }
export interface SleepScale {
  minToFrac: (m: number) => number;
  fracToMin: (f: number) => number;
  seams: number[];
  wakeMin: number | null;
  bedMin: number | null;
}

const DAY = 1440, MAX_MIN = 1435, STEP = 5;
const FALLBACK: SleepSeg[] = [{ startMin: 0, endMin: 360 }, { startMin: 1380, endMin: 1440 }];
const AR = '٠١٢٣٤٥٦٧٨٩';
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const toAr = (s: string): string => s.replace(/\d/g, (d) => AR[Number(d)]);
const snapMin = (m: number): number => clamp(Math.round(m / STEP) * STEP, 0, MAX_MIN);

function normalizeSegments(raw: readonly SleepSeg[]): SleepSeg[] {
  const valid = raw
    .map((s) => ({ startMin: clamp(s.startMin, 0, DAY), endMin: clamp(s.endMin, 0, DAY) }))
    .filter((s) => s.endMin > s.startMin)
    .sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
  const out: SleepSeg[] = [];
  for (const s of valid) {
    const prev = out[out.length - 1];
    if (prev && s.startMin <= prev.endMin) prev.endMin = Math.max(prev.endMin, s.endMin);
    else out.push({ ...s });
  }
  return out;
}

/** Merged [0, 1440] sleep segments. Fallback applies only when `anchors` is undefined. */
export const sleepSegments = (anchors?: AnchorLike[]): SleepSeg[] =>
  anchors === undefined
    ? FALLBACK.map((s) => ({ ...s }))
    : normalizeSegments(anchors.filter((a) => a.kind === 'sleep' && a.endMin > a.startMin).map((a) => ({ startMin: a.startMin, endMin: a.endMin })));

/** Visual track share allocated to total sleep minutes. */
export const sleepShare = (totalMin: number): number =>
  totalMin <= 0 ? 0 : clamp((0.14 * totalMin) / 480, 0.1, 0.18);

interface Piece { m0: number; m1: number; f0: number; f1: number }

/** Piecewise-linear day scale compressing sleep segments while keeping awake resolution high. */
export function buildSleepScale(segs: readonly SleepSeg[]): SleepScale {
  const norm = normalizeSegments(segs);
  const totalSleep = norm.reduce((sum, s) => sum + (s.endMin - s.startMin), 0);
  const seams = norm.flatMap((s) => [s.startMin, s.endMin]).filter((m) => m > 0 && m < DAY);
  const wakeMin = norm.find((s) => s.startMin <= 720 && s.endMin < DAY)?.endMin ?? null;
  const bedMin = [...norm].reverse().find((s) => s.endMin === DAY && s.startMin > 0)?.startMin ?? null;

  if (totalSleep === 0 || totalSleep >= DAY - 60) {
    const full = totalSleep >= DAY - 60;
    return {
      minToFrac: (m) => clamp(m, 0, DAY) / DAY,
      fracToMin: (f) => snapMin(clamp(f, 0, 1) * DAY),
      seams: totalSleep === 0 ? [] : seams, wakeMin: full ? null : wakeMin, bedMin: full ? null : bedMin,
    };
  }

  const wSleep = sleepShare(totalSleep);
  const sleepRate = wSleep / totalSleep, awakeRate = (1 - wSleep) / (DAY - totalSleep);
  const pieces: Piece[] = [];
  let cursor = 0, fCursor = 0;
  const push = (m0: number, m1: number, rate: number) => {
    pieces.push({ m0, m1, f0: fCursor, f1: (fCursor += (m1 - m0) * rate) });
  };
  for (const s of norm) {
    if (s.startMin > cursor) push(cursor, s.startMin, awakeRate);
    push(s.startMin, s.endMin, sleepRate);
    cursor = s.endMin;
  }
  if (cursor < DAY) push(cursor, DAY, awakeRate);
  const last = pieces[pieces.length - 1];
  last.f1 = 1;

  const minToFrac = (m: number): number => {
    const mc = clamp(m, 0, DAY);
    if (mc === 0 || mc === DAY) return mc / DAY;
    const p = pieces.find((x) => mc <= x.m1) ?? last;
    return p.f0 + ((mc - p.m0) / (p.m1 - p.m0)) * (p.f1 - p.f0);
  };
  const fracToMin = (f: number): number => {
    const fc = clamp(f, 0, 1);
    const p = pieces.find((x) => fc <= x.f1) ?? last;
    return snapMin(p.m0 + ((fc - p.f0) / (p.f1 - p.f0)) * (p.m1 - p.m0));
  };
  return { minToFrac, fracToMin, seams, wakeMin, bedMin };
}

/** Compact Arabic 12h clock: `٧ص` on the hour, `٦:٤٥ص` with minutes. */
export function shortClockAr(min: number): string {
  const m = ((Math.round(min) % DAY) + DAY) % DAY, h24 = Math.floor(m / 60), mm = m % 60;
  const h = toAr(String(h24 % 12 || 12)), p = h24 >= 12 ? 'م' : 'ص';
  return mm === 0 ? `${h}${p}` : `${h}:${toAr(String(mm).padStart(2, '0'))}${p}`;
}
