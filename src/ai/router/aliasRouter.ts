import { inquiryReply, missingName } from './inquiry';
import { normalizePhrase } from '../egyptian/normalize';
import type { EgyptianParseContext } from '../egyptian/parse';
import type { UserAlias } from '../memory/aliasStore';
import { matchCommandPatterns, type TierZeroMatch } from './commandPatterns';

export function routeTierZero(text: string, context: EgyptianParseContext, aliases: readonly UserAlias[] = []): TierZeroMatch {
  const norm = normalizePhrase(text);
  const alias = aliases.find((item) => item.norm === norm && item.tool === 'confirmed_proposal');
  if (alias && !inquiryReply(text) && !missingName(text)) {
    return { kind: 'command', command: { tool: alias.tool, args: alias.args }, aliasId: alias.id };
  }
  return matchCommandPatterns(text, context);
}
