import { getAliases, markAliasUsed } from '../../ai/memory/aliasStore';
import { getAiAccount } from '../../ai/memory/accountScope';
import { recordConfirmedTurn } from '../../ai/memory/rollingContext';
import type { GeminiDayState } from '../../ai/localReadState';
import { routeTierZero } from '../../ai/router/aliasRouter';
import { replyToCommand, type LocalReply } from '../../ai/router/localReply';
import { resolveMyDeviceId } from '../../utils/deviceHelpers';

export function runAssistantTierZero(
  query: string, id: string, timeZone: string, day: GeminiDayState | undefined, logCup?: () => boolean,
): LocalReply | undefined {
  const account = getAiAccount();
  const hit = routeTierZero(query, {
    nowMs: Date.now(), timeZone, prayers: day?.prayers,
    waking: day ? { start: day.plan.dayStartMin, end: day.plan.bedtimeMin } : undefined,
  }, getAliases());
  if (hit.kind === 'miss') return undefined;
  if (hit.kind === 'ask') return { text: hit.text };
  const logConfirmedCup = logCup && (() => {
    if (!logCup()) return false;
    recordConfirmedTurn(account, id, query, 'سجّلت كوباية مية.', resolveMyDeviceId());
    return true;
  });
  const reply = replyToCommand(hit.command, day, logConfirmedCup);
  if (reply && hit.aliasId) markAliasUsed(hit.aliasId);
  return reply;
}
