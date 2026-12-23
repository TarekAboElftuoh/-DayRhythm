import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { buildChatTools } from '../../ai/registry';
import { PROPOSE_TASK_ACTIONS_TOOL } from './toolsTasks';

const BASELINE_DIGEST_WITH_READ = '7ce324fe7b3cd9dbc1d31ff7ec1b99b85708b371ad15a91f669f4b106351f746';
const BASELINE_DIGEST_WITHOUT_READ = '930b3c06ac43a710f7617a139ab5a2bacd7e8297bbca786250155feaf79c96a1';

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
