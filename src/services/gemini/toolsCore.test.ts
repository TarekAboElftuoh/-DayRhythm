import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { buildChatTools } from '../../ai/registry';
import { PROPOSE_TASK_ACTIONS_TOOL } from './toolsTasks';

const BASELINE_DIGEST_WITH_READ = 'f06772fa987e1c20821ac23fe10986968b987263a80d110ea1132dfc9726412c';
const BASELINE_DIGEST_WITHOUT_READ = 'afad890fc2ecd62b26c2f225c6e4c698159ee07e0d8301fdaca54b93666237bb';

const EXPECTED_NAMES_WITH_READ = [
  'propose_calendar_actions',
  'propose_task_actions',
  'propose_medication_actions',
  'propose_creative_actions',
  'propose_habit_actions',
  'propose_memory_actions',
  'propose_profile_updates',
  'update_app_settings',
  'get_day',
  'get_history',
  'get_settings',
  'search_memory',
];

function digestTools(includeRead: boolean): string {
  return createHash('sha256').update(JSON.stringify(buildChatTools(includeRead))).digest('hex');
}

describe('buildChatTools() snapshot equivalence (P0.3 split)', () => {
  it('produces byte-identical output for includeRead=true and includeRead=false', () => {
    const withRead = buildChatTools(true);
    const withoutRead = buildChatTools(false);

    expect(withRead[0].functionDeclarations.map((d) => d.name)).toEqual(EXPECTED_NAMES_WITH_READ);
    expect(withoutRead[0].functionDeclarations.map((d) => d.name)).toEqual(EXPECTED_NAMES_WITH_READ.slice(0, 8));
    expect(withRead[0].functionDeclarations[1]).toEqual(PROPOSE_TASK_ACTIONS_TOOL);

    expect(digestTools(true)).toBe(BASELINE_DIGEST_WITH_READ);
    expect(digestTools(false)).toBe(BASELINE_DIGEST_WITHOUT_READ);
  });
});
