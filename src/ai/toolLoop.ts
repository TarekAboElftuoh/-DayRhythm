import type { GeminiFunctionCall } from '../services/geminiSanitizer/callParser';
import type { ReadToolContext } from './readTools';
import { getAction, runDirectAction } from './registry';

export const MAX_READ_HOPS = 4;

export interface GeminiModelPart {
  text?: string;
  thought?: boolean;
  thoughtSignature?: string;
  functionCall?: GeminiFunctionCall & { id?: string; name: string };
}

interface FunctionResponsePart {
  functionResponse: { id?: string; name: string; response: Record<string, unknown> };
}

export interface GeminiContent {
  role: 'user' | 'model';
  parts: Array<GeminiModelPart | FunctionResponsePart>;
}

export interface GeminiRound {
  parts: GeminiModelPart[];
  model: string;
  streamed?: boolean;
}

type Call = NonNullable<GeminiModelPart['functionCall']>;

const isRead = (call: Call) => getAction(call.name)?.riskLevel === 'read';

async function answerCall(call: Call, context: ReadToolContext): Promise<FunctionResponsePart> {
  let response: Record<string, unknown>;
  if (isRead(call)) {
    try {
      response = { result: (await runDirectAction(call, context)) ?? null };
    } catch {
      response = { error: 'The requested local data could not be read' };
    }
  } else {
    // Gemini requires a response in the same order for every call in a parallel batch.
    response = getAction(call.name) || call.name === 'propose_app_settings'
      ? { status: 'pending_user_confirmation', executed: false }
      : { error: 'Unknown function' };
  }
  return { functionResponse: { ...(call.id ? { id: call.id } : {}), name: call.name, response } };
}

export async function runToolLoop(options: {
  contents: GeminiContent[];
  context: ReadToolContext;
  signal?: AbortSignal;
  generate: (contents: GeminiContent[], includeRead: boolean, model?: string) => Promise<GeminiRound>;
}) {
  const { context, generate, signal } = options;
  const contents = [...options.contents];
  const proposals = new Map<string, GeminiFunctionCall>();
  let model: string | undefined;

  for (let hop = 0; hop <= MAX_READ_HOPS; hop++) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const includeRead = hop < MAX_READ_HOPS;
    const round = await generate(contents, includeRead, model);
    model = round.model;
    const calls = round.parts.flatMap(({ functionCall }) =>
      typeof functionCall?.name === 'string' ? [functionCall] : []);
    for (const call of calls) {
      if (!isRead(call)) proposals.set(JSON.stringify([call.name, call.args]), call);
    }
    const hasReads = calls.some(isRead);
    if (!includeRead || !hasReads) {
      const deltas = round.parts.flatMap((part) => !part.thought && typeof part.text === 'string' ? [part.text] : []);
      if (!deltas.join('').trim() && proposals.size === 0 && hasReads) {
        deltas.push('بلغتُ حدّ قراءة البيانات لهذه الرسالة. جرّب طلبًا أكثر تحديدًا.');
      }
      return { deltas, proposals: [...proposals.values()], model, usedReadTools: hop > 0, streamed: Boolean(round.streamed) };
    }
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const responses = await Promise.all(calls.map((call) => answerCall(call, context)));
    // Preserve part boundaries and thought signatures for the next Gemini request.
    contents.push({ role: 'model', parts: round.parts }, { role: 'user', parts: responses });
  }
  throw new Error('Gemini tool loop did not finish');
}
