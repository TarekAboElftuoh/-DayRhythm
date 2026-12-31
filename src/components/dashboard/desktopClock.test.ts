import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { PrayerTimeItem } from '../../types/dayrhythm';
import { DesktopClock } from './DesktopClock';

const item = (id: PrayerTimeItem['id'], nameAr: string, nameEn: string, adhanMinutes: number): PrayerTimeItem => ({
  id, nameAr, nameEn, adhanMinutes, emojiPair: '', alarmMinutes: adhanMinutes - 3, isObligatory: id !== 'sunrise',
});
const prayers = [
  item('fajr', 'الفجر', 'Fajr', 318), item('sunrise', 'الشروق', 'Sunrise', 412), item('dhuhr', 'الظهر', 'Dhuhr', 717),
  item('asr', 'العصر', 'Asr', 882), item('maghrib', 'المغرب', 'Maghrib', 1021), item('isha', 'العشاء', 'Isha', 1105),
];
const render = (props: Partial<Parameters<typeof DesktopClock>[0]>) =>
  renderToStaticMarkup(createElement(DesktopClock, { nowMinutes: 860, language: 'ar', prayers, hijriDay: 22, isFriday: false, ...props }));

describe('DesktopClock', () => {
  it('reads out the time and the next prayer', () => {
    expect(render({})).toContain('aria-label="02:20 م، الصلاة القادمة العصر 02:42 م"');
    expect(render({ nowMinutes: 105.9 })).toContain('aria-label="01:45 ص، الصلاة القادمة الفجر 05:18 ص"');
  });

  it('calls Friday noon by its name', () => {
    expect(render({ nowMinutes: 700, isFriday: true })).toContain('الصلاة القادمة الجمعة 11:57 ص');
  });

  it('shows the moon only at night', () => {
    expect(render({ nowMinutes: 105 })).toContain('dr-horizon__moon');
    expect(render({})).not.toContain('dr-horizon__moon');
  });

  it('survives an empty prayer list', () => {
    expect(render({ prayers: [] })).toContain('aria-label="02:20 م"');
  });
});
