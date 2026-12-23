/** Collects the streamed native chunks of one local prompt. */
import { getBridgeWindow } from '../../services/nativeBridgeTypes';
import { aiSend, createAiReqId } from '../native/aiBridge';
import { AI_EVENTS, type AiLlmChunk, type AiOpArgs } from '../native/aiBridgeTypes';
import { LocalLlmError } from './localErrors';

export const LLM_TIMEOUT_MS = 150_000;
const MAX_REPLY_CHARS = 8_000;

export interface CompleteOptions {
  /** Free chat keeps a reply that hit the token limit; cut-off JSON is useless, so it is dropped. */
  keepCutOff?: boolean;
}
export type Complete = (
  prompt: AiOpArgs['llm.prompt'], signal: AbortSignal, options?: CompleteOptions,
) => Promise<string | undefined>;

/** Rejects with `LocalLlmError` when the engine fails; the user's own abort resolves to nothing. */
export const completeWithLocalLlm: Complete = (prompt, signal, options) => {
  if (signal.aborted) return Promise.resolve(undefined);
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
      finish(chunk.finishReason === 'length' && !options?.keepCutOff ? undefined : text, false);
    };
    const onAbort = () => finish(undefined, true);
    const timer = setTimeout(() => finish(new LocalLlmError('timeout'), true), LLM_TIMEOUT_MS);
    win.addEventListener(AI_EVENTS.llmChunk, onChunk);
    signal.addEventListener('abort', onAbort);
    if (!aiSend('llm.prompt', prompt, { reqId })) finish(new LocalLlmError('bridge_unavailable'), false);
  });
};
