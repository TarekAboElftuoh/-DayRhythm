import type { PrayerTimeItem } from '../../types/dayrhythm';
import { NUMBER, egyptianNumber } from './numbers';

const PRAYERS: Record<string, PrayerTimeItem['id'] | 'jumuah'> = {
  الفجر: 'fajr', الشروق: 'sunrise', الظهر: 'dhuhr', الضهر: 'dhuhr', العصر: 'asr',
  المغرب: 'maghrib', العشاء: 'isha', العشا: 'isha', الجمعه: 'jumuah',
};
export const PRAYER = new RegExp(
  `(?:^| )(?<relation>قبل|بعد|مع|عند|وقت)(?: الصلاه| صلاه| اذان)? (?<prayer>${Object.keys(PRAYERS).join('|')})(?: ب ?(?<offset>${NUMBER}) (?:دقيقه|دقايق|د))?(?=$|[^\\p{L}\\p{N}])`, 'u',
);

export interface PrayerAnchor {
  prayer: PrayerTimeItem['id'] | 'jumuah';
  relation: 'before' | 'after' | 'at';
  offsetMinutes?: number;
}

export function prayerAnchorFor(groups: Record<string, string>): PrayerAnchor {
  const offset = groups.offset === undefined ? undefined : egyptianNumber(groups.offset);
  return {
    prayer: PRAYERS[groups.prayer],
    relation: groups.relation === 'قبل' ? 'before' : groups.relation === 'بعد' ? 'after' : 'at',
    ...(offset !== undefined ? { offsetMinutes: offset } : {}),
  };
}
