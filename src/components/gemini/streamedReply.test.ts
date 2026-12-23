import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { PersistedChatMessage } from '../../types/dayrhythm';
import { persistedSetter } from '../../utils/persistedSetter';
import { openStreamedReply } from './streamedReply';

const question: PersistedChatMessage = { id: 'u-1', role: 'user', mode: 'chat', text: 'رتب يومي' };
let messages: PersistedChatMessage[];
const save = vi.fn();
const setStreamingMsgId = vi.fn();
const onChangeMessages = vi.fn(persistedSetter<PersistedChatMessage[]>((update) => { messages = update(messages); }, save));

const open = (signal: AbortSignal, id = 'm-1') => openStreamedReply({ id, mode: 'chat', signal, onChangeMessages, setStreamingMsgId });

beforeEach(() => {
  messages = [question];
  // Frames never run: what is kept must not depend on what was painted.
  vi.stubGlobal('requestAnimationFrame', vi.fn());
});
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

it('saves once for a whole reply, however many chunks it had', () => {
  const reply = open(new AbortController().signal);
  for (let i = 0; i < 50; i += 1) reply.push('كلمة ');
  expect(onChangeMessages).not.toHaveBeenCalled();
  expect(setStreamingMsgId).toHaveBeenCalledExactlyOnceWith('m-1');
  reply.commit({ id: 'm-1', role: 'model', mode: 'chat', text: 'الرد' });
  expect(save).toHaveBeenCalledTimes(1);
  expect(messages).toMatchObject([question, { id: 'm-1', text: 'الرد' }]);
});

it('keeps the typed text at the moment of a stop, so a reset right after it leaves nothing behind', () => {
  const controller = new AbortController();
  const reply = open(controller.signal);
  reply.push('نص ');
  reply.push('ناقص');
  controller.abort();
  expect(messages[1]).toMatchObject({ id: 'm-1', role: 'model', text: 'نص ناقص' });
  messages = [];
  reply.push(' متأخر');
  reply.keepPartial();
  expect(messages).toEqual([]);
  expect(save).toHaveBeenCalledTimes(1);
});

it('adds nothing when stopped before the first word', () => {
  const controller = new AbortController();
  open(controller.signal);
  controller.abort();
  expect(messages).toEqual([question]);
});

it('keeps each turn its own text when a new one starts before the old one ends', () => {
  const first = open(new AbortController().signal);
  first.push('الأول');
  const second = open(new AbortController().signal, 'm-2');
  second.push('الثاني');
  first.keepPartial();
  second.keepPartial();
  expect(messages.slice(1).map((m) => [m.id, m.text])).toEqual([['m-1', 'الأول'], ['m-2', 'الثاني']]);
});
