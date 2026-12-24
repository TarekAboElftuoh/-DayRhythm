import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PcModalFrameProps } from '../ui/PcModalFrame';
import { CascadeReplanSheet, type CascadeReplanSheetProps } from './CascadeReplanSheet';

const frame = vi.hoisted(() => ({ props: null as PcModalFrameProps | null }));
vi.mock('react-dom', () => ({ createPortal: (node: unknown) => node }));
vi.mock('../ui/PcModalFrame', () => ({
  PcModalFrame: (props: PcModalFrameProps) => { frame.props = props; return null; },
}));
afterEach(() => { vi.unstubAllGlobals(); });

function render(isApplying: boolean) {
  vi.stubGlobal('document', { body: {} });
  const onClose = vi.fn();
  renderToStaticMarkup(createElement(CascadeReplanSheet, {
    open: true, isApplying, onClose, plan: { moves: [], overflow: [], summaryAr: '' },
    shiftMin: 10, onShiftChange: vi.fn(), language: 'ar', canPostponeTomorrow: false,
    onApply: vi.fn(async () => {}), undoToast: null, onUndo: vi.fn(),
  } as unknown as CascadeReplanSheetProps));
  return { onClose, props: frame.props! };
}

describe('CascadeReplanSheet dismissal', () => {
  it('runs on the shared frame as an open, named dialog that Escape/Back can close', () => {
    const { onClose, props } = render(false);
    expect(props.isOpen).toBe(true);
    expect(props.ariaLabel).toBe('إزاحة الجدول');
    props.onClose!();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('cannot be dismissed while the shift is applying', () => {
    const { onClose, props } = render(true);
    props.onClose!();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('frame still provides Escape, Tab trap and focus restore', () => {
    const src = readFileSync('src/components/ui/PcModalFrame.tsx', 'utf8');
    expect(src).toContain("e.key === 'Tab'");
    expect(src).toContain("e.key !== 'Escape'");
    expect(src).toContain('prev.focus({ preventScroll: true })');
  });
});
