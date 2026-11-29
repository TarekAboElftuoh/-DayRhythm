import { parsePythonOrJsonCall } from './callRecovery';
import { extractCallsBalanced } from './callShared';
import type { GeminiFunctionCall } from './callShared';

export { GEMINI_TOOL_KEYS, extractCallsBalanced } from './callShared';
export type { GeminiFunctionCall, ExtractedBalancedCall } from './callShared';


export function sanitizeGeminiOutputText(
  rawText: string,
  existingFnCalls: GeminiFunctionCall[] = []
): { cleanText: string; recoveredFnCalls: GeminiFunctionCall[] } {
  if (!rawText) return { cleanText: '', recoveredFnCalls: [...existingFnCalls] };

  const recoveredFnCalls = [...existingFnCalls];

  // 1. Strip all closed markdown code blocks that are tool calls or contain propose_
  const codeBlockRegex = /```(?:[a-zA-Z0-9_-]+)?\s*([\s\S]*?)\s*```/gi;
  let cleaned = rawText.replace(codeBlockRegex, (match, inner: string) => {
    if (parsePythonOrJsonCall(inner, recoveredFnCalls)) {
      return '';
    }
    return match;
  });

  // 2. Strip unclosed code blocks if they contain propose_ (e.g. while streaming)
  cleaned = cleaned.replace(/```(?:[a-zA-Z0-9_-]+)?\s*(?:propose_[\s\S]*?)$/gi, '');

  // 3. Strip bare tool calls outside code blocks using balanced call detection
  const bareCalls = extractCallsBalanced(cleaned);
  if (bareCalls.length > 0) {
    // Replace from right to left so indices remain stable
    for (let i = bareCalls.length - 1; i >= 0; i--) {
      const call = bareCalls[i];
      parsePythonOrJsonCall(call.fullMatch, recoveredFnCalls);
      cleaned = cleaned.slice(0, call.start) + cleaned.slice(call.end);
    }
  }

  // Remove residual double/triple empty lines and trim
  cleaned = cleaned.replace(/\n{3,}/g, '\n\n').trim();

  return { cleanText: cleaned, recoveredFnCalls };
}

export function cleanDisplayMessageText(rawText?: string | null): string {
  if (!rawText) return '';
  return sanitizeGeminiOutputText(rawText).cleanText;
}

