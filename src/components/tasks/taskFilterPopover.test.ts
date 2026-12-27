import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TaskFilterPopover } from './TaskFilterPopover';

const state = vi.hoisted(() => ({ present: true, backActive: null as boolean | null }));
vi.mock('react-dom', () => ({ createPortal: (node: unknown) => node }));
vi.mock('framer-motion', () => ({
  useIsPresent: () => state.present,
  useReducedMotion: () => false,
  m: {
    div: ({ children, initial, exit, animate: _animate, ...rest }: Record<string, unknown> & { children?: ReactNode }) =>
      createElement('div', { ...rest, 'data-fade': JSON.stringify({ initial, exit }) }, children),
  },
}));
vi.mock('../../utils/useBackPressHandler', () => ({
  useBackPressHandler: (active: boolean) => { state.backActive = active; },
}));
vi.mock('./ListStrip', () => ({ ListStrip: () => null }));
afterEach(() => { vi.unstubAllGlobals(); state.present = true; });

function render() {
  vi.stubGlobal('document', { body: {} });
  return renderToStaticMarkup(createElement(TaskFilterPopover, {
    panelRef: { current: null }, filters: { query: '', priority: null, listId: null }, onChange: () => {},
    sort: 'due', onSort: () => {}, onClose: () => {}, lists: [], counts: {}, total: 0,
    onAdd: () => {}, onRename: () => {}, onRemove: () => {},
  }));
}

describe('TaskFilterPopover overlay', () => {
  it('fades backdrop and surface by opacity only', () => {
    const html = render();
    expect(html.match(/data-fade=/g)).toHaveLength(2);
    expect(html).not.toMatch(/scale|transition-all|backdrop-filter|inert|pointer-events-none/);
    expect(state.backActive).toBe(true);
  });

  it('releases input and Back while exiting', () => {
    state.present = false;
    const html = render();
    expect(html).toContain('pointer-events-none');
    expect(html).toContain('inert=""');
    expect(state.backActive).toBe(false);
  });
});
