/**
 * Dismisses `legacy_*` copies whose source rule is gone. Never hard-deletes.
 * Runs once per account session, and only on two server-confirmed reads.
 */
export function findGhostRowIds(
  rows: Array<{ id: string; createdAt: number; status?: string }>,
  liveIds: ReadonlySet<string>,
  sessionStartMs: number,
): string[] {
  return rows.filter((row) =>
    row.id.startsWith('legacy_') && row.status !== 'dismissed' &&
    row.createdAt < sessionStartMs && !liveIds.has(row.id.slice('legacy_'.length)),
  ).map((row) => row.id);
}
