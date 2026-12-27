/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { habitCloseStep } from './habitCloseStep';

const state = { asking: false, suhoorOpen: false, baseline: 'a', draft: 'a' };

describe('habit form close guard', () => {
  it('closes immediately when clean', () => {
    expect(habitCloseStep(state)).toBe('close');
    expect(habitCloseStep({ ...state, baseline: '' })).toBe('close');
  });

  it('asks before discarding edits, and a second close keeps editing', () => {
    expect(habitCloseStep({ ...state, draft: 'b' })).toBe('ask-discard');
    expect(habitCloseStep({ ...state, draft: 'b', asking: true })).toBe('keep-editing');
    expect(habitCloseStep({ ...state, draft: 'b', suhoorOpen: true })).toBe('cancel-suhoor');
  });

  it('routes Escape, X, Back and backdrop through the guard', () => {
    const src = readFileSync(new URL('../HabitFormModal.tsx', import.meta.url), 'utf8');
    expect(src).toContain("if (e.key === 'Escape') attemptCloseRef.current();");
    expect(src).toContain('useBackPressHandler(habitModalOpen, () => attemptCloseRef.current());');
    expect(src).toContain('<ModalCloseButton onClose={attemptClose} />');
    expect(src).toContain('if (pressOnBackdropRef.current) attemptClose();');
  });
});
