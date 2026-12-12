import { describe, expect, it } from 'vitest';
import {
  findAutoStartCandidate,
  MIN_FOCUS_BLOCK_MIN,
  selectFocusPickerBlocks,
  type FocusBlockOption,
} from './focusBlocks';

function makeOption(blockId: string, durationMin: number, autoStart = false): FocusBlockOption {
  return {
    blockId,
    dateKey: '2026-12-12',
    kind: 'event',
    title: `Block ${blockId}`,
    emoji: '💻',
    startMin: 600,
    durationMin,
    completed: false,
    autoStart,
  };
}

describe('selectFocusPickerBlocks', () => {
  it('hides blocks shorter than 40 min and shows 40+ min blocks', () => {
    const blocks = [makeOption('short_39', 39), makeOption('exact_40', MIN_FOCUS_BLOCK_MIN), makeOption('long_60', 60)];
    expect(selectFocusPickerBlocks(blocks).map((b) => b.blockId)).toEqual(['exact_40', 'long_60']);
  });

  it('keeps an active short block when keepId matches', () => {
    const blocks = [makeOption('short_25', 25), makeOption('long_45', 45)];
    expect(selectFocusPickerBlocks(blocks, 'short_25').map((b) => b.blockId)).toEqual(['short_25', 'long_45']);
  });

  it('prevents auto-start on blocks under 40 min when filtered for auto-start', () => {
    const blocks = [makeOption('short_39', 39, true), makeOption('exact_40', 40, false)];
    const candidate = findAutoStartCandidate({
      blocks: selectFocusPickerBlocks(blocks),
      nowMin: 601,
      activeSanctuaryType: 'none',
      isRunning: false,
      alreadyTriggeredKeys: new Set(),
    });
    expect(candidate).toBeNull();
  });
});
