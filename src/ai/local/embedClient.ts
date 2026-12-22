/**
 * Pack 1 (multilingual-e5-small) over the native bridge.
 * e5 requires "query: " or "passage: " before every text. Both native engines add it from `kind`,
 * so the web side picks the kind and never prefixes the text itself (that would double it).
 */
import { aiRequest } from '../native/aiBridge';

export type EmbedKind = 'query' | 'passage';
export type Embed = (texts: string[], kind: EmbedKind, signal?: AbortSignal) => Promise<number[][] | undefined>;

export const E5_DIMENSIONS = 384;
export const EMBED_BATCH = 16;
const BATCH_TIMEOUT_MS = 30_000;

export function l2Normalize(vector: readonly number[]): number[] | undefined {
  const norm = Math.hypot(...vector);
  return Number.isFinite(norm) && norm > 1e-9 ? vector.map((value) => value / norm) : undefined;
}

/** `undefined` on any failure: a missing engine falls back quietly. */
export const embedTexts: Embed = async (texts, kind, signal) => {
  const vectors: number[][] = [];
  for (let from = 0; from < texts.length; from += EMBED_BATCH) {
    const batch = texts.slice(from, from + EMBED_BATCH);
    const reply = await aiRequest('embed', { texts: batch, kind }, { signal, timeoutMs: BATCH_TIMEOUT_MS });
    if (!reply.ok || reply.data.error || reply.data.vectors?.length !== batch.length) return undefined;
    for (const raw of reply.data.vectors) {
      const vector = Array.isArray(raw) && raw.length === E5_DIMENSIONS ? l2Normalize(raw) : undefined;
      if (!vector) return undefined;
      vectors.push(vector);
    }
  }
  return vectors;
};
