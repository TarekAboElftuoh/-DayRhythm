import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PcModalFrame } from './PcModalFrame';
import { GlassSelectList } from './GlassSelectList';

const env = vi.hoisted(() => ({ effects: [] as Array<() => void>, backdrop: null as unknown }));
vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  useEffect: (effect: () => void) => { env.effects.push(effect); },
}));
vi.mock('react-dom', () => ({ createPortal: (node: unknown) => node }));
vi.mock('../../utils/useBackPressHandler', () => ({ useBackPressHandler: () => {} }));
vi.mock('framer-motion', () => ({
  AnimatePresence: ({ children }: { children: ReactNode }) => children,
  useReducedMotion: () => true,
  m: {
    div: (props: { ref?: { current: unknown }; role?: string; children?: ReactNode }) => {
      if (props.role === 'dialog' && props.ref) props.ref.current = env.backdrop;
      return props.children ?? null;
    },
  },
}));
afterEach(() => { vi.unstubAllGlobals(); env.effects = []; });

function mountFrame() {
  const backdrop = { inert: false, isConnected: true, focus: vi.fn(), contains: () => false, querySelectorAll: () => [] };
  env.backdrop = backdrop;
  let onFocusIn = () => {};
  const doc = {
    body: {},
    activeElement: null as unknown,
    querySelectorAll: () => [backdrop],
    addEventListener: (_: string, listener: () => void) => { onFocusIn = listener; },
    removeEventListener: () => {},
  };
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', { setTimeout: () => 0 });
  vi.stubGlobal('HTMLElement', class {});
  vi.stubGlobal('MutationObserver', class { observe() {} disconnect() {} });
  renderToStaticMarkup(createElement(PcModalFrame, { isOpen: true, backdropClassName: '', panelClassName: '', children: 'x' }));
  env.effects.forEach((effect) => effect());
  backdrop.focus.mockClear();
  const focusOn = (matches: string) => {
    doc.activeElement = { closest: (selector: string) => (selector === matches ? {} : null) };
    onFocusIn();
  };
  return { backdrop, focusOn };
}

describe('PcModalFrame focus containment', () => {
  it('leaves focus in a portaled GlassSelectList menu', () => {
    const { backdrop, focusOn } = mountFrame();
    focusOn('[data-dr-portal-menu]');
    expect(backdrop.focus).not.toHaveBeenCalled();
  });

  it('still pulls back focus that escapes anywhere else', () => {
    const { backdrop, focusOn } = mountFrame();
    focusOn('.somewhere-else');
    expect(backdrop.focus).toHaveBeenCalledTimes(1);
  });

  it('GlassSelectList carries the marker the trap looks for', () => {
    const html = renderToStaticMarkup(createElement(GlassSelectList, {
      label: 'l', value: 'a', options: [{ id: 'a', label: 'A' }], onSelect: () => {}, onClose: () => {},
    }));
    expect(html).toMatch(/data-dr-portal-menu="true" role="listbox"/);
  });
});
