/** The few minutes before an adhan: an event may stay there with one warning, the same on the grid, in the form and in the chat. */
import { formatDurationAr } from './constants';
import { foldSpan, type PrayerSpan } from '../prayer/prayerSpans';

export const prayerGuardNoticeAr = (span: Pick<PrayerSpan, 'nameAr' | 'adhan' | 'guardFrom'>): string =>
  `يتعارض مع فترة الحماية قبل صلاة ${span.nameAr} (${formatDurationAr(span.adhan - span.guardFrom)})`;

const hits = (from: number, to: number, startMin: number, endMin: number): boolean =>
  foldSpan(from, to).some(([s, e]) => startMin < e && Math.max(startMin + 1, endMin) > s);

export const hitsPrayerItself = (span: PrayerSpan, startMin: number, endMin: number): boolean =>
  hits(span.adhan, span.end, startMin, endMin);

/** Warning for [startMin, endMin) that enters a guard and no prayer; null otherwise. */
export function guardOnlyNoticeAr(spans: readonly PrayerSpan[], startMin: number, endMin: number): string | null {
  if (spans.some((s) => hitsPrayerItself(s, startMin, endMin))) return null;
  const near = spans.find((s) => hits(s.guardFrom, s.adhan, startMin, endMin));
  return near ? prayerGuardNoticeAr(near) : null;
}
