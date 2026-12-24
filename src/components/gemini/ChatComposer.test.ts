import type { ReactElement } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';

const slots = vi.hoisted(() => ({ values: [] as unknown[], index: 0 }));
vi.mock('react', async (orig) => ({
  ...(await orig<typeof import('react')>()),
  useState: (init: unknown) => {
    const i = slots.index++;
    if (!(i in slots.values)) slots.values[i] = init;
    return [slots.values[i], (next: unknown) => { slots.values[i] = next; }];
  },
  useRef: (init: unknown) => {
    const i = slots.index++;
    if (!(i in slots.values)) slots.values[i] = { current: init };
    return slots.values[i];
  },
  useCallback: <T extends (...args: unknown[]) => unknown>(fn: T) => fn,
  useEffect: (fn: () => void) => { fn(); },
}));

import { ChatComposer } from './ChatComposer';

type Node = ReactElement<Record<string, unknown> & { children?: unknown }>;
const send = vi.fn((_text: string) => true);

function render(extra: Record<string, unknown> = {}): Node[] {
  slots.index = 0;
  const root = ChatComposer({
    lane: null, onLaneChange: () => undefined, loading: false, textareaRef: { current: null },
    onSendMessage: send, onStopGeneration: () => undefined, ...extra,
  });
  const walk = (node: unknown): Node[] => {
    if (Array.isArray(node)) return node.flatMap(walk);
    if (!node || typeof node !== 'object' || !('props' in node)) return [];
    const el = node as Node;
    return [el, ...walk(el.props.children)];
  };
  return walk(root);
}
const find = (tree: Node[], type: string) => tree.find((n) => n.type === type)?.props as Record<string, (arg: unknown) => void> & { value: string };
const type = (value: string) => find(render(), 'textarea').onChange({ target: { value } });
const submit = () => find(render(), 'form').onSubmit({ preventDefault: () => undefined });
const draft = () => find(render(), 'textarea').value;

beforeEach(() => { slots.values = []; send.mockClear(); send.mockReturnValue(true); });

it('sends its own draft and clears it once accepted', () => {
  type('رتب يومي');
  expect(send).not.toHaveBeenCalled();
  submit();
  expect(send).toHaveBeenCalledExactlyOnceWith('رتب يومي');
  expect(draft()).toBe('');
});

it('keeps the draft when the send is refused', () => {
  send.mockReturnValue(false);
  type('رسالة تانية');
  submit();
  expect(draft()).toBe('رسالة تانية');
});

it('takes a prompt handed over from another screen', () => {
  const consumed = vi.fn();
  render({ initialPrompt: 'لخص يومي', onConsumeInitialPrompt: consumed });
  expect(consumed).toHaveBeenCalledOnce();
  expect(draft()).toBe('لخص يومي');
});
