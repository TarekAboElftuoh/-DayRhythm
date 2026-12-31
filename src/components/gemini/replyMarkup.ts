/** The two marks Gemini uses in a reply: `**bold**` and `- ` lists. Anything else stays plain text. */
export interface ReplyRun { text: string; bold: boolean }
export interface ReplyItem {
  /** Set when the row opens with a clock time, "03:15 م". */
  time: string | null;
  runs: ReplyRun[];
}
export type ReplyBlock = { kind: 'text'; runs: ReplyRun[] } | { kind: 'list'; items: ReplyItem[] };

const BULLET = /^\s*[-•*](?:\s+(.*))?$/;
const CLOCK = /^(\d{1,2})(?::(\d{2}))?\s*([صم])(?!\p{L})\s*(?:[:،–—-]\s*)?/u;

/** A mark that is not closed yet (the reply is still arriving) is dropped, never shown. */
export function parseRuns(text: string): ReplyRun[] {
  const parts = text.split('**');
  const closed = parts.length % 2 === 1;
  return parts
    .map((part, i) => ({ text: part, bold: i % 2 === 1 && (closed || i < parts.length - 1) }))
    .filter((run) => run.text !== '');
}

function parseItem(raw: string): ReplyItem {
  const clock = CLOCK.exec(raw.replace(/^\*\*/, ''));
  if (!clock || Number(clock[1]) < 1 || Number(clock[1]) > 12 || Number(clock[2] ?? 0) > 59) return { time: null, runs: parseRuns(raw) };
  const rest = raw.replace(/^\*\*/, '').slice(clock[0].length);
  const opened = raw.startsWith('**');
  // "**3:15 م** title" leaves a closing mark; "**3:15 م title**" keeps the title bold.
  const body = opened ? (/^\s*\*\*/.test(rest) ? rest.replace(/^\s*\*\*\s*[:،–—-]?\s*/, '') : `**${rest}`) : rest;
  return { time: `${clock[1].padStart(2, '0')}:${clock[2] ?? '00'} ${clock[3]}`, runs: parseRuns(body.trimEnd()) };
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
  for (const line of text.split('\n')) {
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
