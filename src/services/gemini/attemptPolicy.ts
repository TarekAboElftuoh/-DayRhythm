import { GeminiBusyError, GeminiTimeoutError } from './quotaState';

export const STATUS_SLOW_MODEL_AR = 'النموذج الأول تأخر، أجرّب نموذجاً آخر';
export const STATUS_READING_AR = 'أقرأ بيانات يومك';
export const STATUS_RETRY_AR = 'أعيد المحاولة';

/** stop: end the turn · json: same model, one-shot · next / bad-request: another model. */
export type AttemptAction = 'stop' | 'json' | 'next' | 'bad-request';

export interface AttemptState {
  aborted: boolean;
  textShown: boolean;
  wasJson: boolean;
  jsonUsed: boolean;
  badRequestUsed: boolean;
}

const httpStatus = (error: unknown) =>
  error instanceof Error && 'status' in error ? Number(error.status) : undefined;

/** Gemini can report a bad key as HTTP 400, so the message counts too. */
export function isAuthError(error: unknown): boolean {
  const status = httpStatus(error);
  return status === 401 || status === 403 ||
    (error instanceof Error && /API[ _]key not valid|API_KEY_INVALID/i.test(error.message));
}

export function decideAfterError(error: unknown, state: AttemptState): AttemptAction {
  if (state.aborted || isAuthError(error)) return 'stop';
  const network = error instanceof TypeError;
  if (network && typeof navigator !== 'undefined' && navigator.onLine === false) return 'stop';
  const status = httpStatus(error);
  // Empty, broken or in-stream error reply: not a timeout, busy signal or HTTP failure.
  const broken = !(error instanceof GeminiTimeoutError) && !(error instanceof GeminiBusyError) &&
    (status === undefined || status === 200);
  const canJson = !state.wasJson && !state.jsonUsed && !state.badRequestUsed;
  // Visible text is never streamed over by another model.
  if (state.textShown) return broken && canJson ? 'json' : 'stop';
  if (state.badRequestUsed) return 'stop';
  if (broken && !network && status === undefined && canJson) return 'json';
  return status === 400 ? 'bad-request' : 'next';
}
