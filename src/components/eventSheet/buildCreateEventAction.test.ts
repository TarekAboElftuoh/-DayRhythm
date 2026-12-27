import { describe, expect, it } from 'vitest';
import { buildCreateEventAction } from './buildCreateEventAction';

describe('buildCreateEventAction', () => {
  it('returns null when title is empty or whitespace-only', () => {
    expect(
      buildCreateEventAction({
        title: '   ',
        dateIso: '2026-12-11',
        startTime24: '14:30',
        durationMinutes: 30,
      })
    ).toBeNull();
  });

  it('trims title, resolves default description by script, and omits allowOverlap when false', () => {
    const action = buildCreateEventAction({
      title: '  موعد دكتور  ',
      dateIso: '2026-12-11',
      startTime24: '14:30',
      durationMinutes: 45,
      description: '   ',
      allowOverlap: false,
    });

    expect(action).toEqual({
      operation: 'create',
      calendarId: 'primary',
      title: 'موعد دكتور',
      dateIso: '2026-12-11',
      startTime24: '14:30',
      durationMinutes: 45,
      description: 'تم الإنشاء عبر إيقاع اليوم',
    });
    expect(action && 'allowOverlap' in action).toBe(false);
  });

  it('preserves user description, allowOverlap=true, and durationMinutes=0', () => {
    const action = buildCreateEventAction({
      title: 'Dentist',
      dateIso: '2026-12-12',
      startTime24: '09:00',
      durationMinutes: 0,
      description: '  Bring lab results  ',
      allowOverlap: true,
    });

    expect(action).toEqual({
      operation: 'create',
      calendarId: 'primary',
      title: 'Dentist',
      dateIso: '2026-12-12',
      startTime24: '09:00',
      durationMinutes: 0,
      description: 'Bring lab results',
      allowOverlap: true,
    });
  });

  it('resolves Latin and mixed default descriptions when description is omitted', () => {
    const latin = buildCreateEventAction({
      title: 'Team Sync',
      dateIso: '2026-12-12',
      startTime24: '11:00',
      durationMinutes: 30,
    });
    const mixed = buildCreateEventAction({
      title: 'اجتماع Zoom',
      dateIso: '2026-12-12',
      startTime24: '11:00',
      durationMinutes: 30,
    });

    expect(latin?.description).toBe('Created using the DayRhythm dashboard');
    expect(mixed?.description).toBe('تم الإنشاء عبر لوحة إيقاع اليوم | DayRhythm');
  });
});
