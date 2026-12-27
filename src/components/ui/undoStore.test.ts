import { describe, expect, it, vi } from 'vitest';
import { clearUndoOffer, offerUndo, readUndoOffer, subscribeUndoOffer } from './undoStore';

describe('undoStore', () => {
  it('publishes the latest offer and clears it', () => {
    const listener = vi.fn();
    const stop = subscribeUndoOffer(listener);
    offerUndo({ id: 'habit-1', label: 'أ', onUndo: () => {} });
    offerUndo({ id: 'habit-2', label: 'ب', onUndo: () => {} });
    expect(readUndoOffer()?.id).toBe('habit-2');
    clearUndoOffer();
    expect(readUndoOffer()).toBeNull();
    expect(listener).toHaveBeenCalledTimes(3);
    stop();
  });
});
