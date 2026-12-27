/** Two devices' habits, merged day by day so neither side's offline progress is lost. */
import { habitConsistency } from '../engines/rhythm/habitPause';
import { DEFAULT_TZ, getDateIsoInTimeZone } from '../engines/prayerEngine';
import type { DynamicHabit } from '../types/rhythm/habits';

const DAY_FIELDS = ['done', 'outcome', 'ov'] as const;
type DayField = typeof DAY_FIELDS[number];
const MAX_STAMPS = 120;

const stable = (v: unknown): string => JSON.stringify(v, (_, x: unknown) =>
  x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x) ?? '';

/** Everything that is not per-day progress: title, schedule, anchor and so on. */
function definition(h: DynamicHabit): string {
  const { completedDates: _c, dayOutcomes: _o, dailyOverrides: _d, consistency30Day: _s, editedAtMs: _e, dayStamps: _t, ...rest } = h;
  return stable(rest);
}

function dayValue(h: DynamicHabit, date: string, field: DayField): unknown {
  if (field === 'done') return h.completedDates.includes(date) || undefined;
  return field === 'outcome' ? h.dayOutcomes?.[date] : h.dailyOverrides?.[date];
}

const datesOf = (h: DynamicHabit): string[] => [
  ...h.completedDates, ...Object.keys(h.dayOutcomes ?? {}), ...Object.keys(h.dailyOverrides ?? {}),
  ...Object.keys(h.dayStamps ?? {}).map((key) => key.split('|')[0]),
];

function trimStamps(stamps: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(stamps).sort(([a], [b]) => a.localeCompare(b)).slice(-MAX_STAMPS));
}

export function cleanHabitStamps(raw: Partial<DynamicHabit>): Pick<DynamicHabit, 'editedAtMs' | 'dayStamps'> {
  const ms = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
  const stamps = Object.entries(raw.dayStamps ?? {})
    .filter(([key, v]) => /^\d{4}-\d{2}-\d{2}\|(done|outcome|ov)$/.test(key) && ms(v));
  return {
    ...(ms(raw.editedAtMs) && { editedAtMs: raw.editedAtMs }),
    ...(stamps.length > 0 && { dayStamps: trimStamps(Object.fromEntries(stamps)) }),
  };
}

/** Records when this device changed each habit and each of its days. Untouched habits keep their identity. */
export function stampHabitChanges(before: DynamicHabit[], next: DynamicHabit[], now = Date.now()): DynamicHabit[] {
  const prior = new Map(before.map((h) => [h.id, h]));
  return next.map((h) => {
    const old = prior.get(h.id);
    if (old === h) return h;
    if (!old) return { ...h, editedAtMs: now };
    // Past the stamp being replaced, so an edit still wins when the other device's clock runs ahead.
    const after = (prior?: number) => Math.max(now, (prior ?? 0) + 1);
    const dayStamps = { ...h.dayStamps };
    let dayChanged = false;
    for (const date of new Set([...datesOf(old), ...datesOf(h)])) {
      for (const field of DAY_FIELDS) {
        if (stable(dayValue(old, date, field)) === stable(dayValue(h, date, field))) continue;
        dayStamps[`${date}|${field}`] = after(old.dayStamps?.[`${date}|${field}`]);
        dayChanged = true;
      }
    }
    const edited = definition(old) !== definition(h);
    if (!dayChanged && !edited) return h;
    return { ...h, ...(edited && { editedAtMs: after(old.editedAtMs) }), ...(dayChanged && { dayStamps: trimStamps(dayStamps) }) };
  });
}

/**
 * `first` is the copy from the newer list. Per day and field the later stamp wins (so an undo stays
 * undone); unstamped, whatever one side logged survives. Returns `first` itself when nothing changes.
 */
export function mergeHabit(first: DynamicHabit, second: DynamicHabit): DynamicHabit {
  const base = (second.editedAtMs ?? 0) > (first.editedAtMs ?? 0) ? second : first;
  const done: string[] = [];
  const outcomes: NonNullable<DynamicHabit['dayOutcomes']> = {};
  const overrides: NonNullable<DynamicHabit['dailyOverrides']> = {};
  for (const date of [...new Set([...datesOf(first), ...datesOf(second)])].sort()) {
    const pick = (field: DayField): unknown => {
      const mine = first.dayStamps?.[`${date}|${field}`] ?? 0;
      const theirs = second.dayStamps?.[`${date}|${field}`] ?? 0;
      if (mine !== theirs) return dayValue(theirs > mine ? second : first, date, field);
      const a = dayValue(first, date, field);
      const b = dayValue(second, date, field);
      if (field === 'ov' && a && b) {
        const at = (v: unknown) => (v as { updatedAtMs?: number }).updatedAtMs ?? 0;
        return at(b) > at(a) ? b : a;
      }
      return a ?? b;
    };
    let completed = Boolean(pick('done'));
    let outcome = pick('outcome');
    // A day is never both done and skipped: the later action wins, done on a tie.
    if (completed && outcome === 'skipped') {
      const latest = (field: DayField) =>
        Math.max(first.dayStamps?.[`${date}|${field}`] ?? 0, second.dayStamps?.[`${date}|${field}`] ?? 0);
      if (latest('outcome') > latest('done')) completed = false;
      else outcome = undefined;
    }
    if (completed) done.push(date);
    if (outcome) outcomes[date] = outcome as NonNullable<DynamicHabit['dayOutcomes']>[string];
    const override = pick('ov');
    if (override) overrides[date] = override as NonNullable<DynamicHabit['dailyOverrides']>[string];
  }
  const dayStamps = { ...first.dayStamps };
  for (const [key, at] of Object.entries(second.dayStamps ?? {})) dayStamps[key] = Math.max(at, dayStamps[key] ?? 0);
  const out: DynamicHabit = { ...base, completedDates: done.slice(-60) };
  if (Object.keys(outcomes).length || base.dayOutcomes) out.dayOutcomes = outcomes;
  // Same cap as the sanitizer, or the devices keep sending each other the dropped days.
  const kept = Object.entries(overrides).slice(-14);
  if (kept.length) out.dailyOverrides = Object.fromEntries(kept);
  else delete out.dailyOverrides;
  if (Object.keys(dayStamps).length) out.dayStamps = trimStamps(dayStamps);
  if (stable([out.completedDates, out.dayOutcomes]) !== stable([base.completedDates, base.dayOutcomes])) {
    out.consistency30Day = habitConsistency(out, getDateIsoInTimeZone(DEFAULT_TZ));
  }
  return stable(out) === stable(first) ? first : out;
}

/** True when `merged` holds progress or a newer edit that `seen` (the other device's copy) lacks. */
export function hasUnseenHabit(merged: DynamicHabit, seen: DynamicHabit | undefined): boolean {
  if (!seen) return true;
  if ((merged.editedAtMs ?? 0) > (seen.editedAtMs ?? 0) && definition(merged) !== definition(seen)) return true;
  return [...new Set([...datesOf(merged), ...datesOf(seen)])].some((date) =>
    DAY_FIELDS.some((field) => stable(dayValue(merged, date, field)) !== stable(dayValue(seen, date, field))));
}

/** Both lists carry a timestamp: the newer one leads, habits on only one side are kept. */
export function mergeHabitLists(local: DynamicHabit[], incoming: DynamicHabit[], remoteWins: boolean, deleted: string[]) {
  const primary = remoteWins ? incoming : local;
  const secondary = remoteWins ? local : incoming;
  const next = [...primary, ...secondary.filter((h) => !primary.some((o) => o.id === h.id))]
    .filter((h) => !deleted.includes(h.id))
    .map((h) => {
      const other = secondary.find((o) => o.id === h.id);
      return other && other !== h ? mergeHabit(h, other) : h;
    });
  const deletedInIncoming = incoming.some((h) => deleted.includes(h.id));
  const unseen = deletedInIncoming || next.some((h) => hasUnseenHabit(h, incoming.find((o) => o.id === h.id)));
  return { next, unseen };
}
