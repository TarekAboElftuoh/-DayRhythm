export const GEMINI_FAST_CHAIN = ['gemini-3.5-flash-lite', 'gemini-3.6-flash'] as const;
export const GEMINI_ACTION_CHAIN = ['gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-4-hydrogen'] as const;

/** Kept for callers/labels that need "the" default model. */
export const GEMINI_MODEL_CHAIN = GEMINI_ACTION_CHAIN;

export type GeminiRoute = 'fast' | 'action';
const ACTION_FIRST_TOKEN_TIMEOUT_MS = 13_000;
export const GEMINI_CHAT_FIRST_TOKEN_TIMEOUT_MS = ACTION_FIRST_TOKEN_TIMEOUT_MS;
export const GEMINI_SEARCH_FIRST_TOKEN_TIMEOUT_MS = 15_000;
export const GEMINI_CHAT_TOTAL_BUDGET_MS = 40_000;
export const GEMINI_CHAT_NON_STREAM_TIMEOUT_MS = 15_000;

export function firstTokenMsFor(route: GeminiRoute): number {
  return route === 'fast' ? 10_000 : ACTION_FIRST_TOKEN_TIMEOUT_MS;
}

const PERSONAL_CHAT_RE = /(?:جدول|مواعيد|مهام|علاج|ادوي|أدوي|دوا|جرع|صلو|صلا|اذان|أذان|نوم|مي[اه]|عادات|اعدادات|إعدادات|بتاع|يومي|ذاكر|تقويم)/u;
const PERSONAL_CHAT_EN_RE = /\b(?:my|today|tomorrow|schedules?|tasks?|meds?|doses?|prayers?|sleep|habits?)\b/i;
const SMALL_TALK_RE = /^(?:أهلا|اهلا|مرحبا|السلام عليكم|شكرا|شكراً|صباح الخير|مساء الخير|ازيك|عامل ايه|تصبح على خير|تسلم|hi|hello|thanks|good morning)[! ?.،]*$/i;

// Prefer full context for commands, follow-ups and ambiguous requests.
export function routeForChat(text: string): GeminiRoute {
  if (PERSONAL_CHAT_RE.test(text) || PERSONAL_CHAT_EN_RE.test(text)) return 'action';
  return SMALL_TALK_RE.test(text) || /^(?:اشرح لي|اشرحلي|ما معنى|يعني ايه|what is|explain) .+$/i.test(text)
    ? 'fast' : 'action';
}

const unavailable = new Map<string, number>();
const preferred = new Map<GeminiRoute, { model: string; until: number }>();

export function resetModelPreferences() {
  unavailable.clear();
  preferred.clear();
}

export function markModelUnavailable(model: string): void {
  unavailable.set(model, Date.now() + 86_400_000);
}

export function rememberWorkingModel(route: GeminiRoute, model: string): void {
  const current = preferred.get(route);
  // A busy session must not keep extending a fallback's lease.
  if (current?.model === model && current.until > Date.now()) return;
  preferred.set(route, { model, until: Date.now() + 10 * 60_000 });
}

export function resolveGeminiModelOrder(route: GeminiRoute): string[] {
  const base: string[] = [...(route === 'fast' ? GEMINI_FAST_CHAIN : GEMINI_ACTION_CHAIN)];
  const now = Date.now();
  const good = preferred.get(route);
  if (good && good.until > now && base.includes(good.model)) {
    base.splice(base.indexOf(good.model), 1);
    base.unshift(good.model);
  }
  const alive = base.filter((model) => (unavailable.get(model) ?? 0) <= now);
  return alive.length ? alive : base;
}

/** Keep thinking light on the chat model chains. */
export function thinkingConfigFor(model: string, route: GeminiRoute): Record<string, unknown> | undefined {
  if (model.startsWith('gemini-4')) return { thinkingLevel: 'low' };
  if (!model.startsWith('gemini-3')) return undefined;
  return { thinkingLevel: route === 'action' ? 'low' : 'minimal' };
}

export function withModelConfig(
  requestBody: Record<string, unknown>,
  model: string,
  route: GeminiRoute,
  includeThinking: boolean
): Record<string, unknown> {
  const thinking = includeThinking ? thinkingConfigFor(model, route) : undefined;
  if (!thinking) return requestBody;
  const generationConfig = (requestBody.generationConfig as Record<string, unknown> | undefined) ?? {};
  return { ...requestBody, generationConfig: { ...generationConfig, thinkingConfig: thinking } };
}
