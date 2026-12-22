import { beforeAll, describe, expect, it } from 'vitest';
import { routeTierZero } from '../router/aliasRouter';

interface Seed { id: string; text: string; script: string; tool: string; args: Record<string, unknown> }
let seeds: Seed[];
beforeAll(async () => { seeds = (await import('./egyptianSeeds.json')).default; });

const simpleTools = new Set(['propose_hydration_actions', 'propose_task_actions', 'get_day', 'get_history', 'search_memory']);
const context = { nowMs: Date.parse('2026-06-12T12:00:00Z'), timeZone: 'Africa/Cairo' };

describe('Egyptian seeds', () => {
  it('has 180 distinct rows with the planned tool counts and approximately 30% Arabizi', () => {
    expect(seeds).toHaveLength(180);
    expect(new Set(seeds.map(({ id }) => id)).size).toBe(180);
    expect(new Set(seeds.map(({ text }) => text)).size).toBe(180);
    const count = seeds.filter(({ script }) => script === 'arabizi').length;
    expect(count / seeds.length).toBeGreaterThanOrEqual(0.25);
    expect(count / seeds.length).toBeLessThanOrEqual(0.35);
    const counts = Object.fromEntries([...new Set(seeds.map(({ tool }) => tool))]
      .map((tool) => [tool, seeds.filter((row) => row.tool === tool).length]));
    expect(counts).toEqual({
      propose_calendar_actions: 22, update_app_settings: 20, propose_task_actions: 18,
      propose_medication_actions: 16, propose_hydration_actions: 14, propose_habit_actions: 14,
      propose_focus_actions: 12, propose_alarm_actions: 12, propose_screen_shield_actions: 8,
      propose_memory_actions: 8, get_day: 8, propose_ritual_actions: 6, propose_creative_actions: 6,
      get_history: 6, get_settings: 4, get_live_status: 4, search_memory: 2,
    });
  });

  it('matches tool and arguments on at least 95% of the simple-command seeds', () => {
    const simple = seeds.filter(({ tool }) => simpleTools.has(tool));
    expect(simple).toHaveLength(48);
    const bad = simple.flatMap((row) => {
      const hit = routeTierZero(row.text, context);
      if (hit.kind !== 'command' || hit.command.tool !== row.tool) return [row.id];
      const args = Object.entries(row.args).filter(([, value]) => value !== undefined);
      const actual = Object.entries(hit.command.args);
      return args.length === actual.length && args.every(([key, value]) => hit.command.args[key] === value) ? [] : [row.id];
    });
    console.info(`Tier-0 simple seeds: ${simple.length - bad.length}/${simple.length}`);
    expect(bad.length, bad.join(', ')).toBeLessThanOrEqual(Math.floor(simple.length * 0.05));
  });
});
