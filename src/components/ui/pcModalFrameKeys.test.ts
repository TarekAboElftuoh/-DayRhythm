import { createElement, type KeyboardEvent, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PcModalFrame } from './PcModalFrame';

const dom = vi.hoisted(() => ({ onKeyDown: null as null | ((e: unknown) => void) }));
vi.mock('react-dom', () => ({ createPortal: (node: unknown) => node }));
vi.mock('framer-motion', () => ({
  AnimatePresence: ({ children }: { children: ReactNode }) => children,
  useReducedMotion: () => true,
  m: {
    div: (props: { onKeyDown?: (e: KeyboardEvent) => void; children?: ReactNode }) => {
      if (props.onKeyDown) dom.onKeyDown = props.onKeyDown as (e: unknown) => void;
      return props.children ?? null;
    },
  },
}));
afterEach(() => { vi.unstubAllGlobals(); });

const item = () => ({ tabIndex: 0, matches: () => false, closest: () => null, getClientRects: () => [1], focus: vi.fn() });

function open() {
  const [first, last] = [item(), item()];
  const backdrop = { querySelectorAll: () => [first, last], contains: () => true };
  const doc = { body: {}, activeElement: null as unknown, querySelectorAll: () => [backdrop] };
  vi.stubGlobal('document', doc);
  vi.stubGlobal('HTMLElement', class {});
  const onClose = vi.fn();
  renderToStaticMarkup(createElement(PcModalFrame, { isOpen: true, onClose, backdropClassName: '', panelClassName: '', children: 'x' }));
  const press = (key: string, shiftKey = false) => dom.onKeyDown!({
    key, shiftKey, currentTarget: backdrop, nativeEvent: {}, defaultPrevented: false,
    preventDefault: () => {}, stopPropagation: () => {},
  });
  return { first, last, doc, onClose, press };
}

describe('PcModalFrame keyboard', () => {
  it('closes on Escape when it is the top modal', () => {
    const { onClose, press } = open();
    press('Escape');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('wraps Tab and Shift+Tab inside the dialog', () => {
    const { first, last, doc, press } = open();
    doc.activeElement = last;
    press('Tab');
    expect(first.focus).toHaveBeenCalledTimes(1);
    doc.activeElement = first;
    press('Tab', true);
    expect(last.focus).toHaveBeenCalledTimes(1);
  });
});
