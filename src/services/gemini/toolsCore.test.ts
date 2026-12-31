import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { buildChatTools } from '../../ai/registry';
import { PROPOSE_TASK_ACTIONS_TOOL } from './toolsTasks';

const BASELINE_DIGEST_WITH_READ = '2e84efe5ae3b9d9d45a421a33dc96f0a801aa40639d0407db8c91dfeac5bf62d';
const BASELINE_DIGEST_WITHOUT_READ = 'f2e709972f0d12077f0cd6933c02cdf497b9e4bb8c4b5cf561eb384d0ea3b4dc';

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
