/** Collects the streamed native chunks of one local prompt. */
import { getBridgeWindow, type LocalPromptSampling } from '../../services/nativeBridgeTypes';
import { aiSend, createAiReqId } from '../native/aiBridge';
import { AI_EVENTS, type AiLlmChunk, type AiOpArgs } from '../native/aiBridgeTypes';
import { LocalLlmError } from './localErrors';

export const LLM_TIMEOUT_MS = 150_000;
const MAX_REPLY_CHARS = 8_000;

/** Older native builds read only the fields they know, so these are safe to send. */
export interface Sampling extends LocalPromptSampling { temperature: number; top_p: number; repeat_penalty: number }
/** Qwen3.5 non-thinking values. The native side turns thinking off and the schema into `response_format`. */
export const LOCAL_SAMPLING: Sampling = {
  temperature: 0.1, top_p: 0.8, top_k: 20, min_p: 0, presence_penalty: 1.5, repeat_penalty: 1,
};

export type Complete = (
  prompt: AiOpArgs['llm.prompt'] & Partial<Sampling>, signal: AbortSignal,
) => Promise<string | undefined>;

/** Rejects with `LocalLlmError` when the engine fails; the user's own abort resolves to nothing. */
export const completeWithLocalLlm: Complete = (prompt, signal) => {
  if (signal.aborted) return Promise.resolve(undefined);
  // The one door to the model: without a schema it would write free text, so such a prompt never leaves.
  if (!Object.keys(prompt.jsonSchema).length) return Promise.reject(new LocalLlmError('schema_required'));
  const win = getBridgeWindow();
  if (!win) return Promise.reject(new LocalLlmError('bridge_unavailable'));
  const reqId = createAiReqId();
  return new Promise((resolve, reject) => {
    let text = '';
    const finish = (value: string | LocalLlmError | undefined, stopEngine: boolean) => {
      clearTimeout(timer);
      win.removeEventListener(AI_EVENTS.llmChunk, onChunk);
      signal.removeEventListener('abort', onAbort);
      if (stopEngine) aiSend('llm.abort', {}, { reqId });
      if (value instanceof LocalLlmError) reject(value);
      else resolve(value);
    };
    const onChunk = (event: Event) => {
      const chunk = (event as CustomEvent<AiLlmChunk | undefined>).detail;
      if (!chunk || chunk.reqId !== reqId) return;
      if (chunk.error) return finish(new LocalLlmError(chunk.error), false);
      text += chunk.deltaText ?? '';
      if (text.length > MAX_REPLY_CHARS) return finish(undefined, true);
      if (!chunk.done) return;
      if (chunk.finishReason === 'aborted') return finish(new LocalLlmError('aborted'), false);
      // Cut-off JSON is useless, so it is dropped.
      finish(chunk.finishReason === 'length' ? undefined : text, false);
    };
    const onAbort = () => finish(undefined, true);
    const timer = setTimeout(() => finish(new LocalLlmError('timeout'), true), LLM_TIMEOUT_MS);
    win.addEventListener(AI_EVENTS.llmChunk, onChunk);
    signal.addEventListener('abort', onAbort);
    if (!aiSend('llm.prompt', prompt, { reqId })) finish(new LocalLlmError('bridge_unavailable'), false);
  });
};
