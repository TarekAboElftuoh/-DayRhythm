import { describe, expect, it } from 'vitest';
import { QUICK_ACTION_CHIPS, SUGGESTED_PROMPTS } from '../components/gemini/types';
import base from './laneSeeds/egyptianSeeds.json';
import more from './laneSeeds/egyptianSeedsMore.json';
import tierZero from './laneSeeds/tierZeroSeeds.json';
import { classifyLane } from './laneIntent';

const APP_ROWS = [...base, ...more, ...tierZero].filter(({ tool }) => tool !== 'none');

describe('assistant lane', () => {
  it('keeps every app command and read in chat, where the tools are', () => {
    expect(APP_ROWS.length).toBeGreaterThan(300);
    expect(APP_ROWS.filter(({ text }) => classifyLane(text) !== 'chat').map(({ text }) => text)).toEqual([]);
    for (const prompt of [...SUGGESTED_PROMPTS.chat, ...QUICK_ACTION_CHIPS.map((chip) => chip.prompt)]) {
      expect(classifyLane(prompt), prompt).toBe('chat');
    }
  });

  it.each([
    ...SUGGESTED_PROMPTS.maps, 'أقرب مسجد', 'فين أقرب صيدلية فاتحة؟', 'عايز مطعم قريب', 'فيه كافيه جنبي؟',
    'دورلي على صيدلية', 'nearest pharmacy',
  ])('sends "%s" to maps', (text) => expect(classifyLane(text)).toBe('maps'));

  it.each([
    'علاج الصداع النصفي', 'إيه علاج الكحة؟', 'ما هي أعراض نقص فيتامين د؟', 'فوائد المغنيسيوم', 'سعر الدولار النهارده',
    'ابحث عن تاريخ القاهرة', 'الفرق بين الباراسيتامول والإيبوبروفين', 'يعني إيه صيام متقطع', 'هل ينفع أخد الحديد مع الشاي',
    'أفضل الأوقات العلمية لتناول الفيتامينات والمكملات اليومية', 'آخر أخبار مصر', 'عندي صداع إيه العلاج؟', 'مين كسب ماتش امبارح', 'إيه عاصمة كندا',
  ])('sends "%s" to search', (text) => expect(classifyLane(text)).toBe('search'));

  it.each([
    'ضيف مهمة أروح أقرب صيدلية', 'احجزلي معاد في عيادة قريبة بكرة', 'فكرني أشتري علاج من الصيدلية', 'أخدت علاجي النهارده؟',
    'أقرب وقت فاضي أصلي في المسجد', 'مواقيت الصلاة النهارده', 'المغرب الساعة كام؟', 'وضح أكتر', 'إزيك', '',
    'امتى آخد الدوا بتاعي؟', 'عندي معاد في المستشفى الساعة 5',
    'عندي ماتش كورة الساعة 8', 'رايح دهب بكرة', 'مقابلة رئيس القسم بكرة', 'فاتتني جرعات قد إيه', 'أنا تعبان النهارده',
    'هل أخدت الحديد النهارده؟', 'إيه ميعاد الحديد؟', 'كام مغنيسيوم فاضل عندي؟', 'إيه الأخبار؟', 'أخبار المية إيه النهارده؟',
    'مكان الاجتماع فين؟', 'هل خدت فيتامين د؟', 'أخبارك إيه', 'باقي كام جرعة حديد', 'هاخد الأوميجا إمتى وإيه الجرعة',
  ])('keeps "%s" in chat', (text) => expect(classifyLane(text)).toBe('chat'));
});
