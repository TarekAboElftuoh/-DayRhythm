import { describe, expect, it } from 'vitest';
import { parseEgyptian, type EgyptianParseContext } from './parse';

const cairo: EgyptianParseContext = {
  nowMs: Date.parse('2026-12-22T12:10:00Z'), timeZone: 'Africa/Cairo',
  prayers: [{ id: 'fajr', adhanMinutes: 313 }],
  waking: { start: 390, end: 1410 },
};
const at = (iso: string, timeZone = cairo.timeZone) => ({ ...cairo, nowMs: Date.parse(iso), timeZone });

describe('deterministic Egyptian parser', () => {
  it('reads Arabic and Persian digits, Arabizi and exact minutes', () => {
    expect(parseEgyptian('بكره الساعة ٣:۱۷ م', cairo)).toMatchObject({ dateIso: '2026-12-23', time24: '15:17', rest: '', ambiguous: [] });
    expect(parseEgyptian('bokra el sa3a 8 pm', cairo)).toMatchObject({ dateIso: '2026-12-23', time24: '20:00' });
  });

  it('asks when two waking times fit and resolves a single waking candidate', () => {
    expect(parseEgyptian('الساعة 9', cairo)).toMatchObject({ ambiguous: ['time'] });
    expect(parseEgyptian('الساعة 5', cairo)).toMatchObject({ time24: '17:00', ambiguous: [] });
    expect(parseEgyptian('الساعة ثمانيه الا ربع الصبح', cairo)).toMatchObject({ time24: '07:45' });
    expect(parseEgyptian('الساعة 20:79', cairo)).toMatchObject({ ambiguous: ['time'] });
  });

  it('asks about tomorrow at midnight until the supplied dawn', () => {
    expect(parseEgyptian('بكرا', at('2026-12-21T22:00:00Z'))).toMatchObject({ ambiguous: ['date'] });
    expect(parseEgyptian('بكرا', at('2026-12-22T03:13:00Z'))).toMatchObject({ dateIso: '2026-12-23', ambiguous: [] });
  });

  it('crosses month, leap day and Cairo DST by civil date', () => {
    expect(parseEgyptian('بكرا', at('2028-02-28T09:00:00Z')).dateIso).toBe('2028-02-29');
    expect(parseEgyptian('بكرا', at('2026-04-23T18:00:00Z')).dateIso).toBe('2026-04-24');
    expect(parseEgyptian('النهارده', at('2026-04-23T21:30:00Z')).dateIso).toBe('2026-04-23');
    expect(parseEgyptian('النهارده', at('2026-04-23T22:00:00Z')).dateIso).toBe('2026-04-24');
    expect(parseEgyptian('2026-02-30', cairo).ambiguous).toEqual(['date']);
  });

  it('uses the travel zone, Friday and weekday recurrence', () => {
    expect(parseEgyptian('النهارده', at('2026-12-22T02:00:00Z', 'America/New_York')).dateIso).toBe('2026-12-21');
    expect(parseEgyptian('يوم الجمعة بعد صلاة الجمعة', cairo)).toMatchObject({
      dateIso: '2026-12-25', prayerAnchor: { prayer: 'jumuah', relation: 'after' }, ambiguous: [],
    });
    expect(parseEgyptian('كل يوم الجمعة', cairo)).toMatchObject({ recurrence: { weekday: 5 } });
  });

  it('retains prayer anchors on a fasting day and rejects conflicting clocks', () => {
    expect(parseEgyptian('الفطار بعد المغرب ب ٧ دقايق', cairo)).toEqual({
      rest: 'الفطار', prayerAnchor: { prayer: 'maghrib', relation: 'after', offsetMinutes: 7 }, ambiguous: [],
    });
    expect(parseEgyptian('بعد العصر الساعة ٥ م', cairo).ambiguous).toContain('conflict');
  });

  it('reads relative start and independent duration', () => {
    expect(parseEgyptian('مذاكرة كمان ساعة ونص لمدة ١٧ دقيقة', cairo))
      .toMatchObject({ startInMinutes: 90, durationMin: 17, rest: 'مذاكره', ambiguous: [] });
  });
});
