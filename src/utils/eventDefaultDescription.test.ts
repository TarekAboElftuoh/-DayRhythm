import { describe, expect, it } from 'vitest';
import {
  getCalendarFallbackDescription,
  getDefaultCreatedDescription,
  resolveCreatedEventDescription,
  resolveDisplayEventDescription,
} from './eventDefaultDescription';

describe('eventDefaultDescription', () => {
  describe('getDefaultCreatedDescription', () => {
    it('returns Arabic default for Arabic-only titles', () => {
      expect(getDefaultCreatedDescription('اجتماع الفريق')).toBe('تم الإنشاء عبر إيقاع اليوم');
      expect(getDefaultCreatedDescription('🩺 موعد دكتور')).toBe('تم الإنشاء عبر إيقاع اليوم');
    });

    it('returns English default for Latin-only titles', () => {
      expect(getDefaultCreatedDescription('Dentist Appointment')).toBe('Created using the DayRhythm dashboard');
      expect(getDefaultCreatedDescription('📅 Team Sync 2')).toBe('Created using the DayRhythm dashboard');
    });

    it('returns bilingual default for mixed Arabic and Latin titles', () => {
      expect(getDefaultCreatedDescription('اجتماع Zoom مع الفريق')).toBe('تم الإنشاء عبر لوحة إيقاع اليوم | DayRhythm');
      expect(getDefaultCreatedDescription('Review خطة المشروع')).toBe('تم الإنشاء عبر لوحة إيقاع اليوم | DayRhythm');
    });

    it('falls back to Arabic default for numbers, symbols, or empty titles', () => {
      expect(getDefaultCreatedDescription('12345')).toBe('تم الإنشاء عبر إيقاع اليوم');
      expect(getDefaultCreatedDescription('--- ⏰ ---')).toBe('تم الإنشاء عبر إيقاع اليوم');
      expect(getDefaultCreatedDescription('')).toBe('تم الإنشاء عبر إيقاع اليوم');
    });
  });

  describe('resolveCreatedEventDescription', () => {
    it('preserves explicit trimmed user description untouched', () => {
      expect(resolveCreatedEventDescription('اجتماع', '  إحضار التقرير الشهري  ')).toBe('إحضار التقرير الشهري');
      expect(resolveCreatedEventDescription('Dentist', 'Bring insurance card')).toBe('Bring insurance card');
    });

    it('uses language-aware default when user description is empty or whitespace', () => {
      expect(resolveCreatedEventDescription('اجتماع', '')).toBe('تم الإنشاء عبر إيقاع اليوم');
      expect(resolveCreatedEventDescription('Team Sync', '   \n\t  ')).toBe('Created using the DayRhythm dashboard');
      expect(resolveCreatedEventDescription('مراجعة PR', undefined)).toBe('تم الإنشاء عبر لوحة إيقاع اليوم | DayRhythm');
    });
  });

  describe('getCalendarFallbackDescription & resolveDisplayEventDescription', () => {
    it('returns language-aware synced fallback for empty calendar descriptions', () => {
      expect(getCalendarFallbackDescription('موعد طبيب')).toBe('مُزامن من تقويم جوجل');
      expect(getCalendarFallbackDescription('Flight to Cairo')).toBe('Synced from Google Calendar');
      expect(getCalendarFallbackDescription('مكالمة Client Call')).toBe('مُزامن من تقويم جوجل | Google Calendar');
      expect(getCalendarFallbackDescription('2026')).toBe('مُزامن من تقويم جوجل');
      expect(getCalendarFallbackDescription('')).toBe('مُزامن من تقويم جوجل');
    });

    it('shows non-empty calendar description verbatim and fallback when blank', () => {
      expect(resolveDisplayEventDescription('Flight to Cairo', '  Terminal 3  ')).toBe('Terminal 3');
      expect(resolveDisplayEventDescription('Flight to Cairo', '   ')).toBe('Synced from Google Calendar');
      expect(resolveDisplayEventDescription('موعد طبيب', undefined)).toBe('مُزامن من تقويم جوجل');
      expect(resolveDisplayEventDescription('مكالمة Client', '')).toBe('مُزامن من تقويم جوجل | Google Calendar');
    });
  });
});
