/** Local mode has no web, so only a request that truly needs live data may answer "needs internet". */
import { normalizePhrase } from '../egyptian/normalize';
import { classifyLane, type AssistantLane } from '../router/laneIntent';

const words = (list: string) => new RegExp(`(?:^| )(?:و|ف|ب|ل)?(?:ال|لل)?(?:${list})(?= |$)`, 'u');

/** Explicit "search the web" requests. */
const ASK_WEB = /^(?:(?:ممكن|عايز|عاوز|عايزك|عاوزك) )?(?:ت|ا)?(?:ابحث|بحث|دور|دورلي|سيرش|جوجل|search|google)(?:لي)? \S/u;
const PRICE = words('سعر|اسعار|بكام|بورصه|price|prices');
const NEWS = /(?:^| )(?:اخر|احدث) (?:ال)?اخبار(?= |$)|(?:^| )اخبار (?:مصر|العالم|البلد|الكوره|الرياضه|السياسه|الاقتصاد)(?= |$)|(?:^| )(?:news|headlines)(?= |$)/u;
const MATCH = /(?:^| )(?:نتيجه|مين كسب|مين فاز) (?:.+ )?(?:ال)?(?:ماتش|مباراه)(?= |$)/u;
const WEATHER = /(?:^| )(?:(?:حاله|اخبار|توقعات) )?(?:الطقس|درجه الحراره|weather|forecast)(?= |$)|(?:^| )(?:الجو|حاله الجو) (?:.+ )?(?:ايه|كام)(?= |$)|^(?:حاله )?الجو (?:النهارده|بكره)$|(?:^| )(?:هتمطر|بتمطر)(?= |$)/u;

/** A place word alone ("بشرب قهوة هنا") is talk; someone looking for a place says so. */
const SEEKS_PLACE = /(?:^| )(?:اقرب|قريب|قريبه|قريبين|فين|جنبي|جمبي|حواليا|حوالينا|دور|دورلي|ابحث|nearest|nearby|near|find)(?= |$)/u;

export function needsLiveWeb(text: string): boolean {
  const clean = normalizePhrase(text);
  return [ASK_WEB, PRICE, NEWS, MATCH, WEATHER].some((pattern) => pattern.test(clean));
}

/** Re-reads a guessed lane for Local mode. `chat` can still be live (weather); a guessed `search` often is not. */
export function laneForLocal(text: string, guessed: AssistantLane): AssistantLane {
  if (guessed === 'maps') return SEEKS_PLACE.test(normalizePhrase(text)) ? 'maps' : 'chat';
  // "price" alone always means search, so staying in chat proves the message is a command on the user's own data.
  if (!needsLiveWeb(text) || classifyLane(`${text} price`) === 'chat') return 'chat';
  return 'search';
}
