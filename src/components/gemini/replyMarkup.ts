/** The two marks Gemini uses in a reply: `**bold**` and `- ` lists. Anything else stays plain text. */
export interface ReplyRun { text: string; bold: boolean }
export interface ReplyItem {
  /** Set when the row opens with a clock time, "03:15 م". */
  time: string | null;
  /** The end of a "from – to" row. */
  until: string | null;
  runs: ReplyRun[];
}
export type ReplyBlock = { kind: 'text'; runs: ReplyRun[] } | { kind: 'list'; items: ReplyItem[] };

const BULLET = /^\s*[-•*](?:\s+(.*))?$/;
const CLOCK = '(\\d{1,2})(?::(\\d{2}))?\\s*([صم])(?!\\p{L})';
const ONE = new RegExp(`^${CLOCK}`, 'u');
const RANGE = new RegExp(`^${CLOCK}\\s*(?:[-–—]|إلى|لحد)\\s*${CLOCK}`, 'u');
const SEPARATOR = /^\s*[:،–—-]?\s*/;

/** A mark that is not closed yet (the reply is still arriving) is dropped, never shown. */
export function parseRuns(text: string): ReplyRun[] {
  const parts = text.split('**');
  const closed = parts.length % 2 === 1;
  return parts
    .map((part, i) => ({ text: part, bold: i % 2 === 1 && (closed || i < parts.length - 1) }))
    .filter((run) => run.text !== '');
}

/** "03:15 م", or null when the numbers are not a clock. */
function clock(hour: string, minute: string | undefined, half: string): string | null {
  if (Number(hour) < 1 || Number(hour) > 12 || Number(minute ?? 0) > 59) return null;
  return `${hour.padStart(2, '0')}:${minute ?? '00'} ${half}`;
}

function parseItem(raw: string): ReplyItem {
  const plain = { time: null, until: null, runs: parseRuns(raw) };
  const opened = raw.startsWith('**');
  const head = opened ? raw.slice(2) : raw;
  const range = RANGE.exec(head);
  const found = range ?? ONE.exec(head);
  if (!found) return plain;
  const time = clock(found[1], found[2], found[3]);
  const until = range ? clock(range[4], range[5], range[6]) : null;
  if (!time || (range && !until)) return plain;
  const rest = head.slice(found[0].length);
  // "5 م قماش" is metres: a bare hour needs a mark or a separator to be a time in the evening.
  if (!range && !found[2] && found[3] === 'م' && !opened && !/^\s*[:،–—-]/.test(rest)) return plain;
  // "**3:15 م** title" leaves a closing mark; "**3:15 م title**" keeps the title bold.
  const closed = /^\s*[:،–—-]?\s*\*\*/.exec(rest);
  const body = opened && !closed ? `**${rest.replace(SEPARATOR, '')}` : (closed && opened ? rest.slice(closed[0].length) : rest).replace(SEPARATOR, '');
  return { time, until, runs: parseRuns(body.trimEnd()) };
}

export function parseReply(text: string): ReplyBlock[] {
  const blocks: ReplyBlock[] = [];
  let lines: string[] = [];
  let items: ReplyItem[] = [];
  const flushText = () => {
    const body = lines.join('\n').replace(/^\s*\n|\n\s*$/g, '');
    if (body.trim()) blocks.push({ kind: 'text', runs: parseRuns(body) });
    lines = [];
  };
  const flushList = () => {
    if (items.length > 0) blocks.push({ kind: 'list', items });
    items = [];
  };
  for (const line of text.replace(/\*{3}/g, '**').split(/\r?\n/)) {
    const bullet = BULLET.exec(line);
    if (bullet) {
      if (lines.length > 0) flushText();
      if (bullet[1]?.trim()) items.push(parseItem(bullet[1].trim()));
    } else if (items.length > 0 && !line.trim()) {
      continue; // a blank line between two rows keeps one list
    } else {
      flushList();
      lines.push(line);
    }
  }
  flushList();
  flushText();
  return blocks;
}
