/** Test-only: what the grouped seed rankings of the P4.5 gate say. Printed in `ai-models.yml`. */
import { seeds } from './gateFixtures';
import { confidentTool, ROUTER_THRESHOLDS, type RankedTool } from './semanticRouter';

const percent = (part: number, whole: number) => `${((part / (whole || 1)) * 100).toFixed(1)}%`;

/** The widest coverage that keeps 99% precision, or `undefined` when nothing does. */
function bestThresholds(ranked: readonly RankedTool[][]) {
  let best: { score: number; margin: number; coverage: number; precision: number } | undefined;
  for (let score = 0.8; score <= 0.97; score += 0.005) {
    for (let margin = 0; margin <= 0.05; margin += 0.0025) {
      const hits = ranked.map((r, i) => [confidentTool(r, { score, margin, llmFloor: 0 }), seeds[i].tool])
        .filter(([tool]) => tool);
      const precision = hits.filter(([tool, want]) => tool === want).length / (hits.length || 1);
      if (hits.length && precision >= 0.99 && hits.length / seeds.length > (best?.coverage ?? 0)) {
        best = { score, margin, coverage: hits.length / seeds.length, precision };
      }
    }
  }
  return best;
}

/** Prints accuracy, recall and confusions for one text variant and returns its top-1 accuracy. */
export function report(label: string, ranked: readonly RankedTool[][]): number {
  const tools = new Map<string, { rows: number; top1: number; top2: number }>();
  const confused = new Map<string, number>();
  seeds.forEach(({ tool }, i) => {
    const [first, second] = ranked[i];
    const count = tools.get(tool) ?? { rows: 0, top1: 0, top2: 0 };
    tools.set(tool, count);
    count.rows++;
    if (first?.tool === tool) count.top1++;
    else confused.set(`${tool} -> ${first?.tool}`, (confused.get(`${tool} -> ${first?.tool}`) ?? 0) + 1);
    if (first?.tool === tool || second?.tool === tool) count.top2++;
  });
  const total = (key: 'top1' | 'top2') => [...tools.values()].reduce((sum, count) => sum + count[key], 0);
  const recall = [...tools].sort(([, a], [, b]) => a.top1 / a.rows - b.top1 / b.rows)
    .map(([tool, c]) => `  ${tool} ${percent(c.top1, c.rows)} (${c.top1}/${c.rows}), @2 ${percent(c.top2, c.rows)}`);
  const pairs = [...confused].sort((a, b) => b[1] - a[1]).map(([pair, n]) => `  ${n}x ${pair}`);
  const best = bestThresholds(ranked);
  console.info([
    `[${label}] grouped seeds: top-1 ${percent(total('top1'), seeds.length)} (${total('top1')}/${seeds.length}), recall@2 ${percent(total('top2'), seeds.length)}`,
    `thresholds: ${best ? JSON.stringify(best) : 'none reaches 99% precision'}; shipped ${JSON.stringify(ROUTER_THRESHOLDS)}`,
    'per-tool recall:', ...recall,
    'confusions (want -> got):', ...pairs,
  ].join('\n'));
  return total('top1') / seeds.length;
}
