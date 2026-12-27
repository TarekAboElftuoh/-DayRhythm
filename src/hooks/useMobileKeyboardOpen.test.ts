import { expect, it } from 'vitest';
import { resolveKeyboardOpen } from './useMobileKeyboardOpen';

it('requires both shrinkage and editable focus without native IME data', () => {
  expect(resolveKeyboardOpen(null, true, true)).toBe(true);
  expect(resolveKeyboardOpen(null, true, false)).toBe(false);
  expect(resolveKeyboardOpen(null, false, true)).toBe(false);
  expect(resolveKeyboardOpen(null, false, false)).toBe(false);
});

it('respects explicit native open and closed states during resizes', () => {
  expect(resolveKeyboardOpen(true, false, false)).toBe(true);
  expect(resolveKeyboardOpen(false, true, true)).toBe(false);
});
