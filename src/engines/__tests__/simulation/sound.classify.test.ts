import { describe, expect, it } from 'vitest';
import { classifyTaskSound } from '../../audio/sanctuary';

describe('calendar titles get the right sound', () => {
  it('does not match inside another word', () => {
    expect(classifyTaskSound('إصلاح السيارة')).toBe('general');
    expect(classifyTaskSound('media review')).toBe('general');
    expect(classifyTaskSound('boil eggs')).toBe('general');
    expect(classifyTaskSound('callback list')).toBe('general');
  });

  it('still matches prefixed and suffixed Arabic words', () => {
    for (const t of ['صلاة الظهر', 'الصلاة', 'وصلاة التراويح', 'بعد العصر', 'أذان المغرب', 'صلاه الفجر']) {
      expect(classifyTaskSound(t), t).toBe('prayer');
    }
    for (const t of ['اشرب الماء', 'كوب مياه']) expect(classifyTaskSound(t), t).toBe('water');
    for (const t of ['علاج الضغط', 'الدواء', 'فيتامينات', 'medication', 'meds', 'vitamins']) {
      expect(classifyTaskSound(t), t).toBe('medication');
    }
    for (const t of ['مذاكرة', 'المذاكرة', 'الشغل', 'code review', 'working']) {
      expect(classifyTaskSound(t), t).toBe('focus_work');
    }
    for (const t of ['workouts', 'تمشية']) expect(classifyTaskSound(t), t).toBe('walk_health');
    for (const t of ['homework', 'coursework']) expect(classifyTaskSound(t), t).toBe('focus_work');
    for (const t of ['medical checkup', 'multivitamin']) expect(classifyTaskSound(t), t).toBe('medication');
    for (const t of ['القيلولة', 'للنوم', 'استيقاظ']) expect(classifyTaskSound(t), t).toBe('sleep_suhoor');
    for (const t of ['الاجتماع', 'مكالمة', 'meetings']) expect(classifyTaskSound(t), t).toBe('meeting_event');
  });
});
