import { describe, expect, it } from 'vitest';
import { getRegisteredActions } from '../registry';
import { routeTierZero } from '../router/aliasRouter';
import { loadSeeds } from '../router/semanticRouter';
import { authoredSeeds, seedSet } from './seedSet';
import tierZeroSeeds from './tierZeroSeeds.json';

interface Schema {
  properties?: Record<string, Schema>;
  items?: Schema;
  enum?: readonly string[];
  description?: string;
}

const context = { nowMs: Date.parse('2026-06-12T12:00:00Z'), timeZone: 'Africa/Cairo' };

describe('Egyptian seeds', () => {
  it('loads every seed exactly once, with unique IDs and utterances', async () => {
    expect(new Set(seedSet.map(({ id }) => id)).size).toBe(seedSet.length);
    expect(new Set(seedSet.map(({ text }) => text)).size).toBe(seedSet.length);
    expect(await loadSeeds()).toEqual(seedSet.map(({ text, tool }) => ({ text, tool })));
  });

  it('labels Arabic and Arabizi text with 25–35% Arabizi in both seed sets', () => {
    for (const row of seedSet) {
      const script = /[a-z]/i.test(row.text) ? 'arabizi' : 'ar';
      expect(row.script, row.id).toBe(script);
      expect(/\p{Script=Arabic}|[a-z]/iu.test(row.text), row.id).toBe(true);
    }
    for (const rows of [authoredSeeds, seedSet]) {
      const share = rows.filter(({ script }) => script === 'arabizi').length / rows.length;
      expect(share).toBeGreaterThanOrEqual(0.25);
      expect(share).toBeLessThanOrEqual(0.35);
    }
  });

  it('covers every registry tool and operation with at least 12 authored frames per tool', () => {
    const registry = getRegisteredActions();
    const tools = new Set(registry.map(({ id }) => id));
    expect(new Set(authoredSeeds.map(({ tool }) => tool))).toEqual(tools);
    expect(new Set(seedSet.map(({ tool }) => tool))).toEqual(tools);

    for (const { id, schema } of registry) {
      const rows = authoredSeeds.filter(({ tool }) => tool === id);
      expect(new Set(rows.map(({ group }) => group)).size, id).toBeGreaterThanOrEqual(12);
      const properties = (schema as Schema).properties ?? {};
      const operation = Object.values(properties)
        .map(({ items }) => items?.properties?.operation)
        .find((field) => field !== undefined);
      if (operation) {
        // Some tools list their operation values in the schema description.
        const values = operation.enum ?? operation.description?.match(/\b[a-z][a-z_]*\b/g) ?? [];
        expect(values.length, id).toBeGreaterThanOrEqual(1);
        expect(new Set(rows.map(({ args }) => args.operation)), id).toEqual(new Set(values));
      }
      if (properties.metric?.enum) {
        expect(new Set(rows.map(({ args }) => args.metric)), id).toEqual(new Set(properties.metric.enum));
      }
    }
  });

  it('labels every frame and limits authored frames to two rows', () => {
    for (const { id, group } of seedSet) {
      expect(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(group), id).toBe(true);
    }
    // Preserve the original Tier-0 phrases and group their repeated templates together.
    const counts = new Map<string, number>();
    for (const { group } of authoredSeeds) counts.set(group, (counts.get(group) ?? 0) + 1);
    for (const [group, count] of counts) expect(count, group).toBeLessThanOrEqual(2);
  });

  it('includes annotated contrast pairs that route to different tools', () => {
    const pairs = new Map<string, string[]>();
    for (const { contrast, tool } of authoredSeeds) {
      if (contrast) pairs.set(contrast, [...(pairs.get(contrast) ?? []), tool]);
    }
    expect(pairs.size).toBeGreaterThanOrEqual(6);
    for (const [contrast, tools] of pairs) {
      expect(tools, contrast).toHaveLength(2);
      expect(new Set(tools).size, contrast).toBe(2);
    }
  });

  it('matches tool and arguments on at least 95% of the simple-command seeds', () => {
    expect(tierZeroSeeds).toHaveLength(48);
    const bad = tierZeroSeeds.flatMap((row) => {
      const hit = routeTierZero(row.text, context);
      if (hit.kind !== 'command' || hit.command.tool !== row.tool) return [row.id];
      const args = Object.entries(row.args).filter(([, value]) => value !== undefined);
      const actual = Object.entries(hit.command.args);
      return args.length === actual.length && args.every(([key, value]) => hit.command.args[key] === value) ? [] : [row.id];
    });
    console.info(`Tier-0 simple seeds: ${tierZeroSeeds.length - bad.length}/${tierZeroSeeds.length}`);
    expect(bad.length, bad.join(', ')).toBeLessThanOrEqual(Math.floor(tierZeroSeeds.length * 0.05));
  });
});
