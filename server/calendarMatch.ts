type CalendarHit = {
  id?: string | null;
  summary?: string | null;
  recurringEventId?: string | null;
  start?: { dateTime?: string | null; date?: string | null } | null;
};

const plain = (title: string) => title.replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '').replace(/\s+/g, ' ').trim().toLowerCase();

/** Google's text search also matches descriptions and guests: act only on the one event with this title and day. */
export function findExactEventMatch<T extends CalendarHit>(
  items: readonly T[] | undefined,
  title: string,
  dateIso: string,
): T | undefined {
  const hits = (items ?? []).filter((item) =>
    item.id && plain(item.summary ?? '') === plain(title)
    && (item.start?.dateTime ?? item.start?.date ?? '').slice(0, 10) === dateIso);
  return hits.length === 1 ? hits[0] : undefined;
}
