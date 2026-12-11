import { coerceToBundled, DEFAULT_BUNDLED_EMOJI } from './fluentEmojiResolver';

/** Offline title → bundled Fluent 3D emoji rules. Pure: no storage, no network. */

export const FALLBACK_EMOJI = DEFAULT_BUNDLED_EMOJI;

/** Lowercase, no tashkeel / tatweel, أإآ→ا, ة→ه, ى→ي. */
function normalizeAr(text: string): string {
  return text
    .toLowerCase()
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي');
}

/** Normalized cache key: trimmed, whitespace-collapsed, lowercase. */
export const emojiCacheKey = (title: string): string => title.trim().replace(/\s+/g, ' ').toLowerCase();

/** Whole words only; first matching rule wins. Every emoji is guaranteed in the bundled 110 set. */
const RULES: ReadonlyArray<readonly [string, string]> = [
  ['💼', 'بنك البنوك بنوك مصرف bank اجتماع شغل مكتب ميتنج مقابلة عمل meeting work office interview'],
  ['🩺', 'دكتور دكتورة طبيب طبيبة عيادة صيدلية مستشفى كشف تحليل تحاليل أسنان doctor dentist clinic pharmacy hospital'],
  ['🏋️', 'رياضة جيم تمرين تمارين كورة كرة جري gym workout exercise running football'],
  ['📚', 'مذاكرة امتحان محاضرة درس دروس كورس study class lesson exam course lecture'],
  ['🍽️', 'غداء عشاء عشا فطار إفطار أكل قهوة مطعم lunch dinner breakfast coffee restaurant'],
  ['🕌', 'صلاة مسجد جمعة قرآن قران prayer mosque quran'],
  ['📞', 'مكالمة اتصال call phone'],
  ['✈️', 'سفر طيران مطار رحلة سواقة مواصلات توصيل flight travel airport trip drive commute'],
  ['📦', 'تسوق شراء ماركت shopping groceries'],
  ['✨', 'حفلة عيد مناسبة صديق party birthday eid'],
  ['💧', 'ماء مياه شرب water drink hydrate'],
  ['😴', 'نوم نام قيلولة راحة sleep nap rest'],
  ['😌', 'تأمل يوجا استرخاء meditation yoga relax'],
  ['🚶', 'مشي walk walking'],
  ['📖', 'قراءة اقرا كتاب كتب read reading book'],
  ['🧹', 'تنظيف نظافة غسيل كنس clean cleaning laundry chores'],
  ['🍳', 'طبخ طبيخ تحضير cook cooking'],
  ['💊', 'دواء علاج حبوب فيتامين medicine pills vitamin'],
  ['🤝', 'اسرة عائلة اهل زيارة family visit'],
  ['💻', 'برمجة كود مشروع تصميم code coding project design'],
  ['📈', 'فواتير فاتورة دفع سداد bills invoice payment'],
];

const WORD_EMOJI = new Map<string, number>();
RULES.forEach(([, words], rank) => {
  for (const word of normalizeAr(words).split(' ')) if (!WORD_EMOJI.has(word)) WORD_EMOJI.set(word, rank);
});

/** The word itself, then without a leading «و» and / or the article. */
function wordForms(token: string): string[] {
  const noAnd = token.replace(/^و(?=.{2,})/, '');
  const noArticle = (t: string) => t.replace(/^(ال|بال|لل|كال|فال)(?=.{2,})/, '');
  return [token, noAnd, noArticle(token), noArticle(noAnd)];
}

/** Instant offline guess: whole-word keyword → bundled Fluent 3D emoji. */
export function localEventEmoji(title: string): string {
  let best = RULES.length;
  for (const token of normalizeAr(title).split(/[^\p{L}\p{N}]+/u)) {
    if (!token) continue;
    for (const form of wordForms(token)) best = Math.min(best, WORD_EMOJI.get(form) ?? best);
  }
  return coerceToBundled(best < RULES.length ? RULES[best][0] : FALLBACK_EMOJI);
}

/** An answer remembered with the title it answered, so it can never show on another one. */
export interface EmojiAnswer {
  key: string;
  emoji: string;
}

export function pickShownEmoji(p: { key: string; remote: EmojiAnswer | null; cached: string | null }): string {
  if (!p.key) return '';
  if (p.remote?.key === p.key) return coerceToBundled(p.remote.emoji);
  return coerceToBundled(p.cached ?? localEventEmoji(p.key));
}
