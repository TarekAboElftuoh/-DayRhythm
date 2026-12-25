import type { WidgetPrayerItem, WidgetSnapshotV1, WidgetTimelineItem } from '../app/widgetSnapshotBuilder';

const DAY_MS = 86_400_000;
const floorMod = (a: number, b: number) => ((a % b) + b) % b;

/** First instant after `after` with the same time of day as `epoch` (mirrors WidgetStore.nextDaily). */
export const nextDaily = (epoch: number, after: number) => after + DAY_MS - floorMod(after - epoch, DAY_MS);
export const isBetweenDaily = (nowMs: number, from: number, to: number) => floorMod(nowMs - from, DAY_MS) < to - from;

export interface QuickNow { title: string; emoji: string; time12h: string; isNow: boolean }

/** False once the snapshot's calendar day is over in its own time zone (mirrors WidgetStore.isStaleDay). */
export function isSnapshotToday(snapshot: WidgetSnapshotV1, nowMs: number): boolean {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: snapshot.timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(nowMs) === snapshot.todayIso;
  } catch {
    return true;
  }
}

/** Unfinished items that have not ended yet: the snapshot can be hours old. */
export function upcomingItems(snapshot: WidgetSnapshotV1, nowMs: number): WidgetTimelineItem[] {
  return snapshot.timeline.filter((item) => !item.completed && item.endEpochMs > nowMs);
}

/** By time of day, so it stays right after isha and on a day-old snapshot. */
export function nextPrayerAt(snapshot: WidgetSnapshotV1, nowMs: number): WidgetPrayerItem | null {
  return snapshot.prayers
    .filter((p) => p.epochMs > 0)
    .sort((a, b) => nextDaily(a.epochMs, nowMs) - nextDaily(b.epochMs, nowMs))[0] ?? null;
}

/** The pushed now-card while it is still ahead, else the first live timeline item, else the next prayer. */
export function liveNowCard(snapshot: WidgetSnapshotV1 | null, nowMs: number): QuickNow | null {
  if (!snapshot) return null;
  const card = snapshot.nowCard;
  if (card && (card.targetEpochMs > nowMs || (!card.targetEpochMs && isSnapshotToday(snapshot, nowMs)))) return card;
  const item = upcomingItems(snapshot, nowMs)[0];
  if (item) return { title: item.title, emoji: item.emoji, time12h: item.time12h, isNow: item.startEpochMs <= nowMs };
  const prayer = nextPrayerAt(snapshot, nowMs);
  return prayer ? { title: prayer.nameAr, emoji: '🕌', time12h: prayer.time12h, isNow: false } : null;
}
