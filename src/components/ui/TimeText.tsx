import type { ReactNode } from 'react';

/**
 * The one way to show a clock time. Takes an already formatted label ("11:54 ص", "7ص",
 * "11:54 AM", optionally after a "اليوم · " prefix). Arabic: only the digits sit in an LTR
 * `bdi`; ص/م stays outside so it follows them right to left.
 */
const AR_CLOCK = /^(\d{1,2}(?::\d{2})?)\s*([صم])$/;
const HAS_ARABIC = /[\u0600-\u06FF]/;
const PREFIX_GAP = ' · ';

const rtl = (className: string, children: ReactNode) => (
  <span dir="rtl" className={`whitespace-nowrap ${className}`.trim()}>{children}</span>
);

const plain = (value: string, className: string) => (
  <bdi dir={HAS_ARABIC.test(value) ? undefined : 'ltr'} className={className || undefined}>{value}</bdi>
);

function splitPrefix(value: string): [string, string] {
  const at = value.lastIndexOf(PREFIX_GAP);
  return at < 0 ? ['', value] : [value.slice(0, at), value.slice(at + PREFIX_GAP.length)];
}

export function TimeText({ value, className = '' }: { value: string; className?: string }) {
  const [prefix, rest] = splitPrefix(value);
  const clock = AR_CLOCK.exec(rest);
  if (!clock) return plain(value, className);
  return rtl(className, (
    <>
      {prefix && <><bdi>{prefix}</bdi>{PREFIX_GAP}</>}
      <bdi dir="ltr">{clock[1]}</bdi>{` ${clock[2]}`}
    </>
  ));
}

/** A shared ص/م is written once, at the end. */
export function TimeRange({ from, to, className = '' }: { from: string; to: string; className?: string }) {
  const [prefix, rest] = splitPrefix(from);
  const start = AR_CLOCK.exec(rest);
  const end = AR_CLOCK.exec(to);
  if (!start || !end) return plain(`${from} – ${to}`, className);
  return rtl(className, (
    <>
      {prefix && <><bdi>{prefix}</bdi>{PREFIX_GAP}</>}
      <bdi dir="ltr">{start[1]}</bdi>{start[2] === end[2] ? ' – ' : ` ${start[2]} – `}
      <bdi dir="ltr">{end[1]}</bdi>{` ${end[2]}`}
    </>
  ));
}
