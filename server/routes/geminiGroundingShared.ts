import { hashCacheKey, normalizeQueryForCache } from './geminiShared';

export interface GroundingInput {
  query?: string;
  lat?: number;
  lng?: number;
  memories?: Array<{ ruleText: string; category?: string }>;
  constitutionBrief?: string;
  bypassCache?: boolean;
  timeZone?: string;
}

export interface GroundingIO {
  stream: boolean;
  emit: (event: Record<string, unknown>) => void;
  isAborted: () => boolean;
}

export interface MapsPlace {
  title: string;
  uri: string;
  snippets: string[];
}

export interface MapsResult {
  text: string;
  places: MapsPlace[];
  latencyMs: number;
  memoriesAppliedCount: number;
  model: string;
  cached: boolean;
}

export interface SearchSource {
  title: string;
  uri: string;
}

export interface SearchResult {
  text: string;
  sources: SearchSource[];
  latencyMs: number;
  memoriesAppliedCount: number;
  model: string;
  cached: boolean;
}

export interface MapsChunk {
  maps?: { uri?: string; title?: string; placeAnswerSources?: { reviewSnippets?: unknown[] } };
}

export interface WebChunk {
  web?: { uri?: string; title?: string };
}

export const GROUNDING_MODEL = 'gemini-3.1-flash-lite';

export function buildMemLines(memories?: GroundingInput['memories']): string {
  return Array.isArray(memories) && memories.length > 0
    ? `\nقواعد ذاكرة المستخدم:\n${memories
        .slice(0, 10)
        .map((m) => `- ${m.ruleText}`)
        .join('\n')}`
    : '';
}

// Shared geo-keyed cache key: `head` prefixes the key (version tag, optional date), coordinates are
// rounded to `decimals` places. Key layout is identical to the previous per-function versions.
export function buildGeoCacheKey(
  head: unknown[],
  query: string,
  lat: number,
  lng: number,
  decimals: number,
  memories?: Array<{ ruleText: string; category?: string }>,
  constitutionBrief?: string
): string {
  return hashCacheKey([
    ...head,
    normalizeQueryForCache(query),
    lat.toFixed(decimals),
    lng.toFixed(decimals),
    (constitutionBrief ?? '').slice(0, 300),
    (memories ?? []).slice(0, 10).map((m) => m.ruleText),
  ]);
}
