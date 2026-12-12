import type { DayTask, TaskPriority } from '../../types/rhythm/dayTask';
import { MAX_QUICK_CAPTURE_CHARS } from '../../types/rhythm/waveTwo';
import { DEFAULT_LISTS, newId } from '../../components/dashboard/dayTaskModel';
import { localEventEmoji } from '../../utils/emojiRules';
import { shiftHabitDate } from './habitPause';

export type CaptureChipKind = 'duration' | 'date' | 'priority';
export type CaptureDateKind = 'today' | 'tomorrow';

export interface QuickCaptureChip {
  kind: CaptureChipKind;
  start: number;
  end: number;
  raw: string;
  labelAr: string;
  value: string;
}

export interface ParsedQuickCapture {
  title: string;
  rawTrimmed: string;
  durationMin?: number;
  dateIso?: string;
  dateKind?: CaptureDateKind;
  priority?: TaskPriority;
  chips: QuickCaptureChip[];
}

interface RawToken {
  text: string;
  start: number;
  end: number;
}

const MIN_DURATION = 1;
const MAX_DURATION = 480;
const URL_RE = /^(?:https?:\/\/|www\.)/i;
const TRAILING_PUNCT_RE = /[,،.;؛]+$/;
const TASHKEEL_RE = /[\u064B-\u065F\u0670]/g;

const MINUTE_UNITS = new Set(['m', 'min', 'mins', 'minute', 'minutes', 'د', 'دقيقة', 'دقيقه', 'دقائق', 'دقايق']);
const HOUR_UNITS = new Set(['h', 'hr', 'hrs', 'hour', 'hours', 'س', 'ساعة', 'ساعه', 'ساعات']);
const TODAY_TOKENS = new Set(['today', 'اليوم', 'النهارده', 'النهاردة']);
const TOMORROW_TOKENS = new Set(['tomorrow', 'tmrw', 'بكرة', 'بكره', 'غدا']);

const PRIORITY_TOKENS: Record<string, TaskPriority> = {
  '!high': 'high', '!h': 'high', '!p1': 'high', '!urgent': 'high',
  '!عاجل': 'high', '!مهم': 'high', '!مهمة': 'high', '!مهمه': 'high',
  '!عالي': 'high', '!عالية': 'high', '!عاليه': 'high', '!اولوية': 'high', '!اولويه': 'high',
  '!med': 'medium', '!medium': 'medium', '!m': 'medium', '!p2': 'medium',
  '!متوسط': 'medium', '!متوسطة': 'medium', '!متوسطه': 'medium',
  '!low': 'low', '!l': 'low', '!p3': 'low',
  '!منخفض': 'low', '!منخفضة': 'low', '!منخفضه': 'low', '!عادي': 'low', '!هادئ': 'low',
};

const PRIORITY_LABEL_AR: Record<TaskPriority, string> = { high: 'عاجل', medium: 'متوسط', low: 'منخفض' };

function normalizeWord(raw: string): string {
  return raw
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, '.')
    .replace(TRAILING_PUNCT_RE, '')
    .replace(TASHKEEL_RE, '')
    .replace(/[أإآ]/g, 'ا')
    .toLowerCase();
}

function clampDuration(min: number): number | null {
  const rounded = Math.round(min);
  return Number.isFinite(rounded) && rounded >= MIN_DURATION && rounded <= MAX_DURATION ? rounded : null;
}

export function formatCaptureDurationAr(minutes: number): string {
  if (minutes < 60) return `${minutes} د`;
  if (minutes === 60) return 'ساعة';
  if (minutes % 60 === 0) return `${minutes / 60} س`;
  return `${Math.floor(minutes / 60)} س ${minutes % 60} د`;
}

function parseSingleDuration(norm: string): number | null {
  if (norm === 'ساعة' || norm === 'ساعه') return 60;
  if (norm === 'ساعتين' || norm === 'ساعتان') return 120;
  const hm = /^(\d+)h(\d{1,2})m$/.exec(norm);
  if (hm) return clampDuration(Number(hm[1]) * 60 + Number(hm[2]));
  const numUnit = /^(\d+(?:\.\d+)?)([a-z\u0621-\u064a]+)$/.exec(norm);
  if (!numUnit) return null;
  const val = Number(numUnit[1]);
  const unit = numUnit[2];
  if (MINUTE_UNITS.has(unit)) return clampDuration(val);
  if (HOUR_UNITS.has(unit)) return clampDuration(val * 60);
  return null;
}

function parsePairDuration(firstNorm: string, secondNorm: string): number | null {
  if ((firstNorm === 'نصف' || firstNorm === 'نص') && (secondNorm === 'ساعة' || secondNorm === 'ساعه')) return 30;
  if (firstNorm === 'ربع' && (secondNorm === 'ساعة' || secondNorm === 'ساعه')) return 15;
  if (!/^\d+(?:\.\d+)?$/.test(firstNorm)) return null;
  const val = Number(firstNorm);
  if (MINUTE_UNITS.has(secondNorm)) return clampDuration(val);
  if (HOUR_UNITS.has(secondNorm)) return clampDuration(val * 60);
  return null;
}

function tokenize(input: string): RawToken[] {
  const out: RawToken[] = [];
  for (const m of input.matchAll(/\S+/g)) out.push({ text: m[0], start: m.index, end: m.index + m[0].length });
  return out;
}

function stripSpans(input: string, spans: readonly { start: number; end: number }[]): string {
  if (spans.length === 0) return input.trim().replace(/\s+/g, ' ');
  let out = '';
  let cursor = 0;
  for (const span of [...spans].sort((a, b) => a.start - b.start)) {
    if (span.start > cursor) out += input.slice(cursor, span.start);
    out += ' ';
    cursor = Math.max(cursor, span.end);
  }
  return (cursor < input.length ? out + input.slice(cursor) : out).trim().replace(/\s+/g, ' ');
}

/** Pure rule parser for Arabic/English duration, date, and priority cues without mangling the title. */
export function parseQuickCapture(rawInput: string, todayIso: string): ParsedQuickCapture {
  const rawTrimmed = rawInput.trim().slice(0, MAX_QUICK_CAPTURE_CHARS);
  const tokens = tokenize(rawInput);
  let durationHit: { chip: QuickCaptureChip; minutes: number } | null = null;
  let dateHit: { chip: QuickCaptureChip; dateIso: string; dateKind: CaptureDateKind } | null = null;
  let priorityHit: { chip: QuickCaptureChip; priority: TaskPriority } | null = null;

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (URL_RE.test(tok.text)) continue;
    const norm = normalizeWord(tok.text);
    if (!norm) continue;

    if (tok.text.startsWith('!') && norm in PRIORITY_TOKENS) {
      const priority = PRIORITY_TOKENS[norm];
      priorityHit = { priority, chip: { kind: 'priority', start: tok.start, end: tok.end, raw: tok.text, labelAr: PRIORITY_LABEL_AR[priority], value: priority } };
      continue;
    }
    if (TODAY_TOKENS.has(norm)) {
      dateHit = { dateIso: todayIso, dateKind: 'today', chip: { kind: 'date', start: tok.start, end: tok.end, raw: tok.text, labelAr: 'اليوم', value: todayIso } };
      continue;
    }
    if (TOMORROW_TOKENS.has(norm)) {
      const tomorrowIso = shiftHabitDate(todayIso, 1);
      dateHit = { dateIso: tomorrowIso, dateKind: 'tomorrow', chip: { kind: 'date', start: tok.start, end: tok.end, raw: tok.text, labelAr: 'غداً', value: tomorrowIso } };
      continue;
    }
    if (i + 1 < tokens.length && !URL_RE.test(tokens[i + 1].text)) {
      const pairMin = parsePairDuration(norm, normalizeWord(tokens[i + 1].text));
      if (pairMin !== null) {
        const end = tokens[i + 1].end;
        durationHit = { minutes: pairMin, chip: { kind: 'duration', start: tok.start, end, raw: rawInput.slice(tok.start, end), labelAr: formatCaptureDurationAr(pairMin), value: String(pairMin) } };
        i += 1;
        continue;
      }
    }
    const singleMin = parseSingleDuration(norm);
    if (singleMin !== null) {
      durationHit = { minutes: singleMin, chip: { kind: 'duration', start: tok.start, end: tok.end, raw: tok.text, labelAr: formatCaptureDurationAr(singleMin), value: String(singleMin) } };
    }
  }

  const chips = [durationHit?.chip, dateHit?.chip, priorityHit?.chip]
    .filter((c): c is QuickCaptureChip => Boolean(c))
    .sort((a, b) => a.start - b.start);

  const title = stripSpans(rawInput, chips).slice(0, MAX_QUICK_CAPTURE_CHARS);
  return {
    title,
    rawTrimmed,
    ...(durationHit ? { durationMin: durationHit.minutes } : {}),
    ...(dateHit ? { dateIso: dateHit.dateIso, dateKind: dateHit.dateKind } : {}),
    ...(priorityHit ? { priority: priorityHit.priority } : {}),
    chips,
  };
}

/** Removes one parsed chip span from the draft and collapses surrounding whitespace smoothly. */
export function removeCaptureChip(draft: string, chip: Pick<QuickCaptureChip, 'start' | 'end'>): string {
  const left = draft.slice(0, Math.max(0, chip.start)).trimEnd();
  const right = draft.slice(Math.max(chip.start, chip.end)).trimStart();
  if (!left) return right;
  if (!right) return left;
  return `${left} ${right}`;
}

/** Creates an untimed DayTask so quick captures always land in the unplaced tray, never on the live timeline. */
export function buildUnplacedCaptureTask(
  parsed: ParsedQuickCapture,
  opts: { defaultDateIso: string; nowMs: number },
): DayTask | null {
  const title = parsed.title.trim().slice(0, MAX_QUICK_CAPTURE_CHARS);
  if (!title) return null;
  const scheduledDate = parsed.dateIso ?? opts.defaultDateIso;
  return {
    id: newId(),
    title,
    emoji: localEventEmoji(title),
    completed: false,
    listId: DEFAULT_LISTS[0],
    priority: parsed.priority ?? 'medium',
    scheduledDate,
    ...(parsed.dateIso ? { dueDate: parsed.dateIso } : {}),
    ...(typeof parsed.durationMin === 'number' ? { durationMin: parsed.durationMin } : {}),
    subtasks: [],
    createdAt: opts.nowMs,
    updatedAtMs: opts.nowMs,
  };
}
