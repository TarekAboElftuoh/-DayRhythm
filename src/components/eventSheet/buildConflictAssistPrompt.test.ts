import { describe, expect, it } from 'vitest';
import { formatTime24To12h } from '../../engines/prayerEngine';
import { buildConflictAssistPrompt } from './buildConflictAssistPrompt';

describe('buildConflictAssistPrompt', () => {
  it('builds the Arabic reschedule prompt with duration and joined warnings', () => {
    const prompt = buildConflictAssistPrompt({
      title: '  موعد الأسنان  ',
      dateIso: '2026-12-11',
      startTime24: '15:30',
      durationMinutes: 45,
      warnings: ['يتعارض مع صلاة العصر', 'يتعارض مع اجتماع'],
    });

    const expectedTime = formatTime24To12h('15:30', 'ar');
    expect(prompt).toBe(
      `عاوز أضيف حدث «موعد الأسنان» يوم 2026-12-11 الساعة ${expectedTime} لمدة 45 دقيقة، بس النظام نبّهني إن فيه تعارض: يتعارض مع صلاة العصر، يتعارض مع اجتماع. اقترح عليّ أنسب وقت فاضي بدون تضارب مع الصلاة والنوم وأحداثي.`
    );
  });

  it('uses default title fallback and بدون مدة when duration is 0', () => {
    const prompt = buildConflictAssistPrompt({
      title: '   ',
      dateIso: '2026-12-12',
      startTime24: '09:00',
      durationMinutes: 0,
      warnings: ['يتعارض مع وقت النوم'],
    });

    const expectedTime = formatTime24To12h('09:00', 'ar');
    expect(prompt).toContain('«حدث جديد»');
    expect(prompt).toContain(`الساعة ${expectedTime} بدون مدة،`);
    expect(prompt).toContain('يتعارض مع وقت النوم.');
  });
});
