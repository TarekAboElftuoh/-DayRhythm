/** Picks the one item an assistant action means. Anything unclear matches nothing, so it is refused, not guessed. */
export interface TargetMatch<T> {
  target?: T;
  /** More than one item fits the title. */
  ambiguous: boolean;
}

export function matchAssistantTarget<T extends { id: string }>(
  items: T[],
  wanted: { id?: string; title: string },
  titleOf: (item: T) => string,
  { partial = true } = {}
): TargetMatch<T> {
  // A given id decides alone: a stale one must not fall back to a title.
  if (wanted.id) return { target: items.find((item) => item.id === wanted.id), ambiguous: false };
  const needle = wanted.title.trim().toLowerCase();
  const title = (item: T) => titleOf(item).trim().toLowerCase();
  let found = items.filter((item) => title(item) === needle);
  if (!found.length && partial && needle.length >= 2) found = items.filter((item) => title(item).includes(needle));
  return { target: found.length === 1 ? found[0] : undefined, ambiguous: found.length > 1 };
}
