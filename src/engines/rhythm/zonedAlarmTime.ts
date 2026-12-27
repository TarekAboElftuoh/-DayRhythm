// Epoch time of a wall-clock minute in a time zone. Adding 86 400 000 ms (or elapsed minutes) is wrong
// across a DST change, so every alarm minute is resolved from its real date. Dependency-free.

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    });
    formatters.set(timeZone, f);
  }
  return f;
}

/** The zone's wall clock at `ms`, written as if it were UTC. */
function wallAsUtc(ms: number, timeZone: string): number {
  const parts = formatterFor(timeZone).formatToParts(new Date(ms));
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value);
  return Date.UTC(part('year'), part('month') - 1, part('day'), part('hour') % 24, part('minute'));
}

/**
 * `minuteOfDay` on `dateIso` (local wall clock) as epoch ms. Minutes outside 0–1439 move to the neighbor
 * dates. A repeated hour (clocks back) gives its first occurrence; a skipped one (clocks forward) lands
 * the same distance after the jump.
 */
export function zonedMinuteToEpochMs(dateIso: string, minuteOfDay: number, timeZone: string): number {
  const [y, m, d] = dateIso.split('-').map(Number);
  const wall = Date.UTC(y, m - 1, d, 0, Math.round(minuteOfDay));
  const offsetAt = (ms: number) => wallAsUtc(ms, timeZone) - ms;
  const before = wall - offsetAt(wall - 86_400_000);
  const after = wall - offsetAt(wall + 86_400_000);
  const valid = [before, after].filter((t) => wallAsUtc(t, timeZone) === wall);
  return valid.length > 0 ? Math.min(...valid) : before;
}
