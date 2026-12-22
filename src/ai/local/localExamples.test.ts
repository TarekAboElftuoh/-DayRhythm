import { describe, expect, it } from 'vitest';
import { getAction } from '../registry';
import { loadSeeds } from '../router/semanticRouter';
import { LOCAL_EXAMPLES } from './localExamples';
import { buildLocalSchema, LOCAL_LLM_TOOLS, matchesSchema } from './toolJsonSchema';

describe('local tool names and examples', () => {
  it('has one schema-valid example for every tool the small model may use', () => {
    expect(new Set(LOCAL_EXAMPLES.map((e) => e.tool))).toEqual(LOCAL_LLM_TOOLS);
    const invalid = LOCAL_EXAMPLES.filter(({ tool, args }) => !matchesSchema({ tool, args }, buildLocalSchema([tool])));
    expect(invalid.map((e) => e.tool)).toEqual([]);
  });

  it('maps every seed tool to a registered action', async () => {
    const unknown = [...new Set((await loadSeeds()).map((s) => s.tool))].filter((tool) => !getAction(tool));
    expect(unknown).toEqual([]);
  });
});
