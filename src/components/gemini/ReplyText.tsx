import { useMemo } from 'react';
import { TimeText } from '../ui/TimeText';
import { parseReply, type ReplyRun } from './replyMarkup';

const Runs = ({ runs }: { runs: ReplyRun[] }) => runs.map((run, i) => (run.bold ? <strong key={i} className="font-bold">{run.text}</strong> : run.text));

/** An assistant reply: plain paragraphs, and lists as quiet rows with the time first. */
export function ReplyText({ text }: { text: string }) {
  const blocks = useMemo(() => parseReply(text), [text]);
  return blocks.map((block, i) => (block.kind === 'text' ? (
    <div key={i} dir="auto"><Runs runs={block.runs} /></div>
  ) : (
    <ul key={i} dir="auto" className="my-2.5 divide-y divide-hairline rounded-xl border border-hairline bg-well px-3">
      {block.items.map((item, j) => (
        <li key={j} className="flex min-h-10 items-center gap-3 py-1.5 text-sm">
          {item.time && <TimeText value={item.time} className="shrink-0 font-mono-tabular font-bold text-[var(--dr-ink-on-wash)]" />}
          <span className="min-w-0 [overflow-wrap:anywhere]"><Runs runs={item.runs} /></span>
        </li>
      ))}
    </ul>
  )));
}
