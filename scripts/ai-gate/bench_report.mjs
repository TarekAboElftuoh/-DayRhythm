/** Markdown summary for `bench_models.mjs`: hit rates, false positives, speed and confusion pairs per model. */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const VARIANTS = ['described', 'no_none'];
const short = (tool) => tool.replace(/^propose_|_actions$/g, '');
const median = (values) => {
  const s = values.filter(Number.isFinite).sort((a, b) => a - b);
  return s.length ? (s[Math.floor((s.length - 1) / 2)] + s[Math.ceil((s.length - 1) / 2)]) / 2 : NaN;
};
const num = (value, digits = 1) => (Number.isFinite(value) ? value.toFixed(digits) : 'n/a');

export function writeReport(results, out) {
  const lines = ['## AI model bench', '',
    '| Model | Hit `described` | Hit `no_none` | False positive (`described`) | Valid JSON | Median s | Gen tok/s | Truncated | Errors |',
    '|---|---|---|---|---|---|---|---|---|'];
  const details = [];
  for (const [key, { records, failure }] of Object.entries(results)) {
    if (failure) details.push('', `**${key} FAILED:** ${failure}`);
    if (!records.length) continue;
    const of = (variant, positive) => records.filter((r) => r.variant === variant && (r.expected !== 'none') === positive);
    const hit = (variant) => `${of(variant, true).filter((r) => r.picked === r.expected).length}/${of(variant, true).length}`;
    const none = of('described', false);
    const fp = none.filter((r) => r.status === 'ok' && r.picked !== 'none').length;
    const unscored = none.filter((r) => r.status !== 'ok').length;
    lines.push(`| ${key} | ${hit('described')} | ${hit('no_none')} | ${fp}/${none.length}${unscored ? ` (+${unscored} unscored)` : ''} `
      + `| ${records.filter((r) => r.status === 'ok').length}/${records.length} | ${num(median(records.map((r) => r.ms)) / 1000)} `
      + `| ${num(median(records.map((r) => r.genTps)))} | ${records.filter((r) => r.finish === 'length').length} `
      + `| ${records.filter((r) => r.status === 'error').length} |`);
    for (const variant of VARIANTS) {
      const misses = of(variant, true).filter((r) => r.picked !== r.expected);
      const pairs = {};
      for (const r of misses.filter((m) => !['none', 'invalid', 'error'].includes(m.picked))) {
        const pair = `${short(r.expected)}→${short(r.picked)}`;
        pairs[pair] = (pairs[pair] ?? 0) + 1;
      }
      const top = Object.entries(pairs).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([p, n]) => `${p} ${n}`).join(', ');
      const count = (picked) => misses.filter((r) => r.picked === picked).length;
      const watch = [['calendar', 'alarm'], ['ritual', 'task']].map(([from, to]) => {
        const offered = of(variant, true).filter((r) => short(r.expected) === from && r.tools.map(short).includes(to));
        return `${from}→${to} ${offered.filter((r) => short(r.picked) === to).length}/${offered.length}`;
      });
      details.push('', `**${key} \`${variant}\`** wrong tool: ${top || 'none'}; →none ${count('none')}, `
        + `invalid ${count('invalid')}, error ${count('error')}; watched: ${watch.join(', ')}`);
    }
  }
  writeFileSync(join(out, 'summary.md'), `${[...lines, ...details].join('\n')}\n`);
}
