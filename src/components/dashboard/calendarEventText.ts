import type { GoogleCalendarEventItem } from '../../types/dayrhythm';
import { getDateIsoInTimeZone } from '../../engines/prayerEngine';
import { cleanCalendarText } from '../../services/apiClient';

export function eventDateIso(isoStr: string, timeZone: string): string {
  if (!isoStr) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoStr)) return isoStr;
  const d = new Date(isoStr);
  return Number.isNaN(d.getTime()) ? isoStr.slice(0, 10) : getDateIsoInTimeZone(timeZone, d);
}

/** Title and detail of a Google event; an emoji-only title borrows the first description line. */
export const resolveCalendarEventText = (ev: GoogleCalendarEventItem): { title: string; detail: string } => {
  const rawSummary = (ev.summary || '').trim();
  const cleanedDesc = cleanCalendarText(ev.description);
  const descLines = cleanedDesc.split('\n').map((line) => line.trim()).filter(Boolean);
  const strippedSummary = rawSummary.replace(/\p{Extended_Pictographic}/gu, '').replace(/[\uFE0F\u200D\u20E3·\-–—|•]+/g, ' ').trim();
  if (strippedSummary.length > 0) {
    return { title: rawSummary, detail: descLines.length > 0 && descLines[0] !== rawSummary ? descLines.join(' · ') : '' };
  }
  if (descLines.length > 0) {
    return { title: `${rawSummary ? `${rawSummary} ` : ''}${descLines[0]}`.trim(), detail: descLines.slice(1).join(' · ') };
  }
  return { title: rawSummary || 'موعد', detail: '' };
};
