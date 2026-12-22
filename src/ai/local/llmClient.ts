/** Pack 2 over the native bridge: collects the streamed chunks of one prompt. */
import { getBridgeWindow } from '../../services/nativeBridgeTypes';
import { aiSend, createAiReqId } from '../native/aiBridge';
import { AI_EVENTS, type AiLlmChunk, type AiOpArgs } from '../native/aiBridgeTypes';

const LLM_TIMEOUT_MS = 40_000;
const MAX_REPLY_CHARS = 8_000;

export type Complete = (prompt: AiOpArgs['llm.prompt'], signal: AbortSignal) => Promise<string | undefined>;

export const completeWithLocalLlm: Complete = (prompt, signal) => {
  const win = getBridgeWindow();
  if (!win || signal.aborted) return Promise.resolve(undefined);
  const reqId = createAiReqId();
  return new Promise((resolve) => {
    let text = '';
    const finish = (value: string | undefined, stopEngine: boolean) => {
      clearTimeout(timer);
      win.removeEventListener(AI_EVENTS.llmChunk, onChunk);
      signal.removeEventListener('abort', onAbort);
      if (stopEngine) aiSend('llm.abort', {}, { reqId });
      resolve(value);
    };
    const onChunk = (event: Event) => {
      const chunk = (event as CustomEvent<AiLlmChunk | undefined>).detail;
      if (!chunk || chunk.reqId !== reqId) return;
      if (chunk.error) return finish(undefined, false);
      text += chunk.deltaText ?? '';
      if (text.length > MAX_REPLY_CHARS) return finish(undefined, true);
      // A cut-off answer is not valid JSON, so it is dropped.
      if (chunk.done) finish(chunk.finishReason === 'length' ? undefined : text, false);
    };
    const onAbort = () => finish(undefined, true);
    const timer = setTimeout(() => finish(undefined, true), LLM_TIMEOUT_MS);
    win.addEventListener(AI_EVENTS.llmChunk, onChunk);
    signal.addEventListener('abort', onAbort);
    if (!aiSend('llm.prompt', prompt, { reqId })) finish(undefined, false);
  });
};
