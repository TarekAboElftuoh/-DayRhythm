import type { ChatRequestPayload } from './config';

export function promptContext(payload: ChatRequestPayload, lean: boolean): string {
  const profile = payload.contextSummary?.slice(0, lean ? 600 : 1800) ?? '';
  const learned = payload.learnedContext?.trim().slice(0, 2200);
  return learned ? profile + '\n\n=== السياق الأخير والأسلوب والأمثلة ===\n' + learned : profile;
}
