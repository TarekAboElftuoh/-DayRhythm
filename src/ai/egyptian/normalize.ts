const ARABIZI: Record<string, string> = {
  bokra: 'بكره', bokrah: 'بكره', bukra: 'بكره', embare7: 'امبارح', delwa2ty: 'دلوقتي',
  elnaharda: 'النهارده', elyom: 'اليوم', ba3d: 'بعد', abl: 'قبل',
  el3asr: 'العصر', elmaghreb: 'المغرب', elmaghrib: 'المغرب', elfagr: 'الفجر',
  eldohr: 'الضهر', el3esha: 'العشا', 'el-sa3a': 'الساعه', sa3a: 'ساعه',
  de2ee2a: 'دقيقه', da2aye2: 'دقايق', nos: 'نص', rob3: 'ربع', saba7an: 'صباحا', masa2an: 'مساء',
  sherebt: 'شربت', sherbt: 'شربت', kob: 'كوب', kobaya: 'كوبايه', kobayet: 'كوبايه',
  maya: 'ميه', mayya: 'ميه', mayah: 'مياه', saggel: 'سجل', zeed: 'زود', deef: 'ضيف',
  elsa3a: 'الساعه', elgom3a: 'الجمعه', youm: 'يوم',
  '3ed': 'عد', gadwal: 'جدول', gadwaly: 'جدولي', wareeny: 'وريني', mohema: 'مهمه',
  kol: 'كل', yom: 'يوم', wala: 'ولا', a5er: 'اخر',
  el3elag: 'العلاج', '3elag': 'علاج', dawa: 'دواء', gora3a: 'جرعه', gor3a: 'جرعه',
  '5adt': 'خدت', khadt: 'خدت', '5adto': 'خدته', khadto: 'خدته',
  neseet: 'نسيت', neset: 'نسيت', emsa7: 'امسح', sheel: 'شيل', elghy: 'الغي',
  salah: 'صلاه', salat: 'صلاه', adhan: 'اذان', azan: 'اذان',
};

export function normalizeEgyptian(text: string): string {
  return text.normalize('NFKC').toLowerCase().replace(/[\u0610-\u061a\u064b-\u065f\u0670ـ\u200e\u200f\u061c]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 15))
    .replace(/\bel (sa3a|3asr|gom3a|maghreb|dohr|3esha|fagr)\b/g, 'el$1')
    .replace(/[a-z0-9]+(?:-[a-z0-9]+)*/g, (word) => ARABIZI[word] ?? word)
    .replace(/\s+/g, ' ').trim();
}

export function normalizePhrase(text: string): string {
  return normalizeEgyptian(text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function trigramSimilarity(a: string, b: string): number {
  const grams = (s: string) => new Set(Array.from({ length: Math.max(0, s.length - 2) }, (_, i) => s.slice(i, i + 3)));
  if (a === b) return a ? 1 : 0;
  const left = grams(a);
  const right = grams(b);
  const overlap = [...left].filter((g) => right.has(g)).length;
  return overlap ? overlap / (left.size + right.size - overlap) : 0;
}
