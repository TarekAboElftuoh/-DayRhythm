import type { PendingProposal } from '../../types/dayrhythm';
import { normalizeEgyptian, normalizePhrase } from '../egyptian/normalize';
import { isAiAccount, subscribeAiAccount, type AiAccountScope } from '../memory/accountScope';
import { canSaveAlias, getAliases, type LearnedCommand } from '../memory/aliasStore';
import { splitClauses } from './multiIntent';

export type LearningOffer =
  | { kind: 'alias'; phrase: string; command: LearnedCommand }
  | { kind: 'edit' | 'correction'; phrase: string; command: LearnedCommand };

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

const attempts = new Map<string, { fingerprint: string; count: number }>();
subscribeAiAccount(() => attempts.clear());

function fingerprint(value: unknown): string {
  return JSON.stringify(value, (_, part: unknown) => {
    if (!part || typeof part !== 'object' || Array.isArray(part)) return part;
    return Object.fromEntries(Object.entries(part).sort(([a], [b]) => a.localeCompare(b)));
  });
}

export function learnFromProposal(
  account: AiAccountScope, phrase: string, command: LearnedCommand, edited = false,
): LearningOffer | undefined {
  if (!account.uid || !isAiAccount(account)) return undefined;
  const norm = normalizePhrase(phrase);
  // A card holds one half of a two-command message; learning the whole phrase from it would drop the other half.
  if (!norm || splitClauses(phrase)) return undefined;
  if (edited || /^(?:لا|لاه|لأ|لاء)?\s*قصدي(?: |$)/u.test(normalizeEgyptian(phrase))) {
    return { kind: edited ? 'edit' : 'correction', phrase, command };
  }
  if (!canSaveAlias(phrase, command) || norm.split(' ').length > 8 || getAliases().some((alias) => alias.norm === norm)) return undefined;
  const key = fingerprint(command);
  const previous = attempts.get(norm);
  const count = previous?.fingerprint === key ? previous.count + 1 : 1;
  if (attempts.size >= 200 && !attempts.has(norm)) {
    const oldest = attempts.keys().next().value;
    if (oldest) attempts.delete(oldest);
  }
  attempts.set(norm, { fingerprint: key, count });
  return count >= 2 ? { kind: 'alias', phrase, command } : undefined;
}
