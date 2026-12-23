import type { PendingProposal } from '../../types/dayrhythm';
import { normalizeEgyptian, normalizePhrase } from '../egyptian/normalize';
import { isAiAccount, type AiAccountScope } from './accountScope';
import type { LearnedCommand } from './styleStore';

export type LearningOffer = { kind: 'edit' | 'correction'; phrase: string; command: LearnedCommand };

const KEYS = [
  'actions', 'taskActions', 'medicationActions', 'creativeActions', 'habitActions', 'memoryActions',
  'profileUpdates', 'appSettings', 'settingsPatchProposal',
  'hydrationActions', 'focusActions', 'alarmActions', 'shieldActions', 'ritualActions',
] as const;

export function proposalCommand(proposal: PendingProposal): LearnedCommand {
  const args: Record<string, unknown> = {};
  for (const key of KEYS) {
    const value = proposal[key];
    if (Array.isArray(value) ? value.length : value !== undefined) args[key] = value;
  }
  return { tool: 'confirmed_proposal', args };
}

/** Offers to remember a change the user edited or corrected; it then reaches Gemini as a style example. */
export function learnFromProposal(
  account: AiAccountScope, phrase: string, command: LearnedCommand, edited = false,
): LearningOffer | undefined {
  if (!account.uid || !isAiAccount(account) || !normalizePhrase(phrase)) return undefined;
  if (!edited && !/^(?:لا|لاه|لأ|لاء)?\s*قصدي(?: |$)/u.test(normalizeEgyptian(phrase))) return undefined;
  return { kind: edited ? 'edit' : 'correction', phrase, command };
}
