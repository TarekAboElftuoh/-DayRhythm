import { describe, expect, it } from 'vitest';
import { selectReleasesToPrune } from './prune-releases.mjs';

// v3.0.1 is the oldest; a higher number is newer. Input order is oldest-first on purpose.
const releases = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    tag_name: `v3.0.${index + 1}`,
    created_at: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
    draft: false,
  }));

describe('GitHub release retention', () => {
  it('prunes everything beyond the 15 newest', () => {
    expect(selectReleasesToPrune(releases(20), ['v3.0.20'])).toEqual(['v3.0.5', 'v3.0.4', 'v3.0.3', 'v3.0.2', 'v3.0.1']);
  });

  it('never prunes Latest or the new tag, even when they are old', () => {
    expect(selectReleasesToPrune(releases(20), ['v3.0.2', 'v3.0.4'])).toEqual(['v3.0.5', 'v3.0.3', 'v3.0.1']);
  });

  it('deletes nothing at 15 or fewer', () => {
    expect(selectReleasesToPrune(releases(15), [])).toEqual([]);
    expect(selectReleasesToPrune(releases(3), [])).toEqual([]);
  });

  it('neither counts nor deletes drafts', () => {
    const list = releases(16);
    list[15].draft = true;
    expect(selectReleasesToPrune(list, [])).toEqual([]);
  });
});
