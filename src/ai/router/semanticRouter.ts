/** Tier-1: nearest-seed tool ranking with e5 vectors. It picks a tool, never the arguments. */
import { readVectors, writeVectors } from '../memory/vectorStore';
import type { Embed } from '../local/embedClient';

/** Starting values. Replace with the numbers printed by the accuracy gate (ai-models.yml). */
export const ROUTER_THRESHOLDS = { score: 0.9, margin: 0.015, llmFloor: 0.82 };

export interface RouterSeed { text: string; tool: string }
export interface RankedTool { tool: string; score: number }

/** The seed set names the shield tool differently from the registry. */
export const registryTool = (tool: string): string =>
  tool === 'propose_screen_shield_actions' ? 'propose_shield_actions' : tool;

export const loadSeeds = async (): Promise<RouterSeed[]> => (await import('../seed/egyptianSeeds.json')).default
  .map(({ text, tool }) => ({ text, tool: registryTool(tool) }));

function hash(text: string): string {
  let value = 2166136261;
  for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 16777619);
  return (value >>> 0).toString(36);
}

const dot = (a: readonly number[], b: readonly number[]) => a.reduce((sum, value, i) => sum + value * b[i], 0);

export function rankTools(query: readonly number[], seeds: readonly RouterSeed[], vectors: readonly number[][]): RankedTool[] {
  const best = new Map<string, number>();
  seeds.forEach(({ tool }, i) => {
    const score = dot(query, vectors[i]);
    if (score > (best.get(tool) ?? -Infinity)) best.set(tool, score);
  });
  return [...best].map(([tool, score]) => ({ tool, score })).sort((a, b) => b.score - a.score);
}

/** The top tool, only when both the score and the gap to the second tool are large enough. */
export function confidentTool(ranked: readonly RankedTool[], limits = ROUTER_THRESHOLDS): string | undefined {
  const [first, second] = ranked;
  if (!first || first.score < limits.score) return undefined;
  return first.score - (second?.score ?? 0) >= limits.margin ? first.tool : undefined;
}

export function createSemanticRouter(embed: Embed, packVersion: string, load: () => Promise<RouterSeed[]> = loadSeeds) {
  let index: Promise<{ seeds: RouterSeed[]; vectors: number[][] } | undefined> | undefined;
  let ready = false;

  const build = async () => {
    const seeds = await load();
    const key = `${packVersion}:${hash(seeds.map((s) => `${s.tool}|${s.text}`).join('\n'))}`;
    let vectors = await readVectors(key);
    if (vectors?.length !== seeds.length) {
      vectors = await embed(seeds.map((s) => s.text), 'passage');
      if (!vectors) return undefined;
      await writeVectors(key, vectors);
    }
    ready = true;
    return { seeds, vectors };
  };
  /** Not tied to one turn's signal, so a stopped message does not waste the work. */
  const warm = () => (index ??= build().catch(() => undefined).then((built) => {
    if (!built) index = undefined;
    return built;
  }));

  return {
    warm,
    isReady: () => ready,
    async rank(text: string, signal?: AbortSignal): Promise<RankedTool[]> {
      const built = await warm();
      signal?.throwIfAborted();
      if (!built) return [];
      const query = await embed([text], 'query', signal);
      return query ? rankTools(query[0], built.seeds, built.vectors) : [];
    },
  };
}

export type SemanticRouter = ReturnType<typeof createSemanticRouter>;
