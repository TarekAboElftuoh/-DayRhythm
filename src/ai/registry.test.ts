import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { createAiRuntimeActions, type AiRuntimeSource } from '../app/useAiRuntimeActions';
import { ProposalActionLists } from '../components/gemini/ProposalActionLists';
import { RUNTIME_ROWS } from '../components/gemini/ProposalRuntimeLists';
import { runtimeActionKeys } from '../services/geminiSanitizer/proposalPayload';
import type { PendingProposal } from '../types/dayrhythm';
import { buildChatTools, getRegisteredActions } from './registry';

/** Which proposal list each write tool fills. A new write tool must be added here. */
const PROPOSAL_KEY: Record<string, keyof PendingProposal> = {
  propose_calendar_actions: 'actions',
  propose_task_actions: 'taskActions',
  propose_medication_actions: 'medicationActions',
  propose_creative_actions: 'creativeActions',
  propose_habit_actions: 'habitActions',
  propose_memory_actions: 'memoryActions',
  propose_hydration_actions: 'hydrationActions',
  propose_focus_actions: 'focusActions',
  propose_alarm_actions: 'alarmActions',
  propose_shield_actions: 'shieldActions',
  propose_ritual_actions: 'ritualActions',
};

const SAMPLE: Record<string, object> = {
  actions: { operation: 'delete', title: 'عينة' },
  taskActions: { operation: 'create', title: 'عينة' },
  medicationActions: { operation: 'remove', name: 'عينة' },
  creativeActions: { operation: 'remove', name: 'عينة' },
  habitActions: { operation: 'remove', title: 'عينة' },
  memoryActions: { operation: 'add', category: 'general', ruleText: 'عينة' },
  hydrationActions: { operation: 'undo_last' },
  focusActions: { operation: 'pause' },
  alarmActions: { operation: 'dismiss_all' },
  shieldActions: { operation: 'enable' },
  ritualActions: { operation: 'mark_done', ritualId: 'room_weekly' },
};

describe('registry coverage', () => {
  it('offers 18 tools', () => {
    expect(buildChatTools()[0].functionDeclarations).toHaveLength(18);
  });

  it('gives every write tool a mapper, a card row and, for runtime tools, an executor', () => {
    const executors = createAiRuntimeActions(() => ({} as AiRuntimeSource));
    const writes = getRegisteredActions().filter((a) => a.riskLevel !== 'read' && a.kind !== 'settings');
    expect(writes.map((a) => a.id).sort()).toEqual(Object.keys(PROPOSAL_KEY).sort());
    for (const { id, toProposal } of writes) {
      const key = PROPOSAL_KEY[id];
      expect(toProposal, id).toBeTypeOf('function');
      const proposal = { summaryAr: '', actions: [], status: 'pending', [key]: [SAMPLE[key]] } as PendingProposal;
      const markup = renderToStaticMarkup(createElement(ProposalActionLists, { proposal, language: 'ar' }));
      expect(markup, id).toContain('<li');
    }
    for (const key of runtimeActionKeys) {
      expect(executors[key], key).toBeTypeOf('function');
      expect(RUNTIME_ROWS[key], key).toBeDefined();
    }
  });
});
