/** Text helpers shared by the guards that catch «عملت كذا» replies no tool call backs up. */

const NOT_CLAIM_WORDS = 'لم|لن|لو|اذا|لما|ما|مش|هل|انت|انتي|حضرتك|اللي|التي|الذي|يكون|كنت';

/** Rejects a verb right after a word that makes it a denial, a condition, or something the user did. */
export const notAClaim = (extraWords = '') => `(?<!(?<!\\p{L})(?:${NOT_CLAIM_WORDS}${extraWords})\\s+)`;

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');
}

export function splitSentences(text: string): string[] {
  return text.match(/[^.!\n؟?]+[.!؟?]*/g) ?? [];
}
