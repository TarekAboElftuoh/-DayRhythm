import { useMemo } from 'react';
import { TimeRange, TimeText } from '../ui/TimeText';
import { parseReply, type ReplyRun } from './replyMarkup';

const HAS_ARABIC = /[\u0600-\u06FF]/;
const TIME_CLS = 'shrink-0 font-mono-tabular font-bold text-[var(--dr-ink-on-wash)]';

const Runs = ({ runs }: { runs: ReplyRun[] }) => runs.map((run, i) => (run.bold ? <strong key={i} className="font-bold">{run.text}</strong> : run.text));

/** Sits right after the last word while the reply is still arriving. */
const Caret = () => (
  <span className="me-1 inline-block h-3.5 w-1.5 bg-[var(--dr-aqua)] align-middle motion-safe:animate-pulse" aria-hidden="true" />
);

/** An assistant reply: plain paragraphs, and lists as quiet rows with the time first. */
export function ReplyText({ text, typing = false }: { text: string; typing?: boolean }) {
  const blocks = useMemo(() => parseReply(text), [text]);
  // One direction for the whole reply: a first word like "Gemini" must not turn an Arabic line around.
  const dir = HAS_ARABIC.test(text) ? 'rtl' : 'auto';
  if (blocks.length === 0) return typing ? <Caret /> : null;
  return blocks.map((block, i) => {
    const last = typing && i === blocks.length - 1;
    if (block.kind === 'text') return <div key={i} dir={dir}><Runs runs={block.runs} />{last && <Caret />}</div>;
    return (
      <ul key={i} dir={dir} className="my-2.5 divide-y divide-hairline rounded-xl border border-hairline bg-well px-3">
        {block.items.map((item, j) => (
          <li key={j} className="flex min-h-10 items-center gap-3 py-1.5 text-sm">
            {item.time && (item.until
              ? <TimeRange from={item.time} to={item.until} className={TIME_CLS} />
              : <TimeText value={item.time} className={TIME_CLS} />)}
            <span className="min-w-0 [overflow-wrap:anywhere]"><Runs runs={item.runs} />{last && j === block.items.length - 1 && <Caret />}</span>
          </li>
        ))}
      </ul>
    );
  });
}
