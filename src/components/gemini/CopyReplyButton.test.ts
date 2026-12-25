import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PersistedChatMessage } from '../../types/dayrhythm';

const slot = vi.hoisted(() => ({ mocked: false, value: undefined as unknown }));
vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  const useState = ((init: unknown) => (slot.mocked
    ? [slot.value ?? init, (next: unknown) => { slot.value = next; }]
    : actual.useState(init))) as typeof actual.useState;
  return { ...actual, default: { ...actual, useState }, useState };
});
vi.mock('../../ai/memoryStore', async (importOriginal) => ({
  ...(await importOriginal<object>()), getUsedMemoriesForQuery: () => [],
}));

import { ChatMessageList, CopyReplyButton } from './ChatMessageList';

const writeText = vi.fn<(text: string) => Promise<void>>();
const button = (streaming = false) => (CopyReplyButton as (p: { text: string; streaming: boolean }) => React.ReactElement<{ onClick: () => void }>)({ text: '  خد الدوا بعد الأكل  ', streaming });

function renderList(messages: PersistedChatMessage[], streamingMsgId: string | null = null): string {
  const props = {
    visibleMessages: messages, loading: false, streamingMsgId, streamStatusText: '', language: 'ar',
    activeLocation: { timeZone: 'Africa/Cairo' }, lifeProfile: {}, userCoords: { lat: 30, lng: 31 },
    scrollContainerRef: { current: null }, threadEndRef: { current: null }, executingProposalId: null,
  } as unknown as React.ComponentProps<typeof ChatMessageList>;
  return renderToStaticMarkup(React.createElement(ChatMessageList, props));
}
const user: PersistedChatMessage = { id: 'u1', role: 'user', mode: 'chat', text: 'سؤال' };
const reply: PersistedChatMessage = { id: 'm1', role: 'model', mode: 'chat', text: 'الرد' };
const copyButtons = (html: string) => html.match(/<button[^>]*aria-label="نسخ الرد"[^>]*>/g) ?? [];

describe('AI reply copy', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    slot.mocked = true;
    slot.value = undefined;
    writeText.mockReset().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
  });
  afterEach(() => { slot.mocked = false; vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('copies the displayed text, confirms, then returns to idle', async () => {
    button().props.onClick();
    await vi.advanceTimersByTimeAsync(0);
    expect(writeText).toHaveBeenCalledWith('خد الدوا بعد الأكل');
    expect(renderToStaticMarkup(button())).toContain('تم النسخ');
    await vi.advanceTimersByTimeAsync(2000);
    expect(renderToStaticMarkup(button())).not.toContain('تم النسخ');
  });

  it('reports a refused clipboard instead of claiming success', async () => {
    writeText.mockRejectedValue(new Error('denied'));
    button().props.onClick();
    await vi.advanceTimersByTimeAsync(0);
    expect(renderToStaticMarkup(button())).toContain('تعذر النسخ');
  });

  it('gives only finished assistant replies an enabled 44px button and selectable text', () => {
    slot.mocked = false;
    const html = renderList([user, reply, { ...reply, id: 'm2', error: true }]);
    expect(copyButtons(html)).toHaveLength(1);
    expect(copyButtons(html)[0]).toContain('min-h-[44px] min-w-[44px]');
    expect(copyButtons(html)[0]).not.toContain('disabled=""');
    expect(html).toMatch(/<div class="select-text[^"]*">الرد/);
  });

  it('keeps the slot mounted but disabled while the reply streams', () => {
    slot.mocked = false;
    expect(copyButtons(renderList([user, reply], 'm1'))[0]).toContain('disabled=""');
  });
});
