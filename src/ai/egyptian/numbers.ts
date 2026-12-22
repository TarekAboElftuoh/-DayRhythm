const NUMBERS: Record<string, number> = {
  صفر: 0, واحد: 1, واحده: 1, اتنين: 2, اثنين: 2, تلاته: 3, ثلاثه: 3,
  اربعه: 4, خمسه: 5, سته: 6, سبعه: 7, تمانيه: 8, ثمانيه: 8, تسعه: 9,
  عشره: 10, حداشر: 11, اتناشر: 12, تلتاشر: 13, عشرين: 20, تلاتين: 30,
  اربعين: 40, خمسين: 50,
};

export const NUMBER = `(?:\\d+|${Object.keys(NUMBERS).join('|')})`;

export function egyptianNumber(value: string): number {
  return NUMBERS[value] ?? Number(value);
}
