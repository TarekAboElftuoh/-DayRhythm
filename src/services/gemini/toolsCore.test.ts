import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { buildChatTools } from '../../ai/registry';
import { PROPOSE_TASK_ACTIONS_TOOL } from './toolsTasks';

const BASELINE_DIGEST_WITH_READ = '762076acbfbf15a6d31466031015ca3bcadcc0b6420f5a248bbe917af779a21b';
const BASELINE_DIGEST_WITHOUT_READ = 'e0ff8b41e6e12f527680c030bf83fcc8ca0482c85803e3273c8148036f30fb47';

const EXPECTED_NAMES_WITH_READ = [
  'propose_calendar_actions',
  'propose_task_actions',
  'propose_medication_actions',
  'propose_creative_actions',
  'propose_habit_actions',
  'propose_hydration_actions',
  'propose_focus_actions',
  'propose_alarm_actions',
  'propose_shield_actions',
  'propose_ritual_actions',
  'propose_memory_actions',
  'propose_profile_updates',
  'update_app_settings',
  'get_day',
  'get_history',
  'get_settings',
  'search_memory',
  'get_live_status',
];

function digestTools(includeRead: boolean): string {
  return createHash('sha256').update(JSON.stringify(buildChatTools(includeRead))).digest('hex');
}

describe('buildChatTools() snapshot (18 tools, P1)', () => {
  it('keeps declarations stable for includeRead=true and includeRead=false', () => {
    const withRead = buildChatTools(true);
    const withoutRead = buildChatTools(false);

    expect(withRead[0].functionDeclarations.map((d) => d.name)).toEqual(EXPECTED_NAMES_WITH_READ);
    expect(withoutRead[0].functionDeclarations.map((d) => d.name)).toEqual(EXPECTED_NAMES_WITH_READ.slice(0, 13));
    expect(withRead[0].functionDeclarations[1]).toEqual(PROPOSE_TASK_ACTIONS_TOOL);

    expect(digestTools(true)).toBe(BASELINE_DIGEST_WITH_READ);
    expect(digestTools(false)).toBe(BASELINE_DIGEST_WITHOUT_READ);
  });
});
it.each([true, false])('keeps prayer settings out of write schemas (reads %s)', (reads) => {
  const settings = buildChatTools(reads)[0].functionDeclarations.filter(
    ({ name }) => name === 'propose_profile_updates' || name === 'update_app_settings',
  );
  expect(settings).toHaveLength(2);
  expect(JSON.stringify(settings)).not.toMatch(
    /"(adhanMinutes|prayerDurations|prayerSilenceMinutes|fajrSilenceMinutes|oneTimeSilenceMinutes|oneTimeSilenceDateKey|adhanLeadMinutes|adhanSoundInSilent|includePrayerAnchors|prayer)":/,
  );
});
