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

describe('back pain is not the Dhuhr prayer', () => {
  it.each(['ألم الظهر', 'وجع الظهر', 'آلام أسفل الظهر', 'وجع في الظهر', 'الألم في ظهري', 'تمارين الظهر'])(
    '%s never counts as prayer',
    (title) => expect(classifyTaskSound(title)).not.toBe('prayer'),
  );

  it.each(['الظهر', 'صلاة الظهر', 'أذان الظهر', 'صلاة الظهر رغم ألم الظهر', 'مسكن ألم بعد الظهر'])(
    '%s stays prayer',
    (title) => expect(classifyTaskSound(title)).toBe('prayer'),
  );

  it('keeps the medication match for a back-pain medicine', () => {
    expect(classifyTaskSound('دواء ألم الظهر')).toBe('medication');
    expect(classifyTaskSound('ألم الظهر')).toBe('general');
  });
});
