import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { SETTING_CONFLICT_LABEL_AR } from '../../ai/memory/memoryConflicts';
import { retrieveRelevantMemories } from '../../ai/memoryStore';
import { DEFAULT_LIFE_PROFILE } from '../../engines/lifeRhythmEngine';
import type { MemoryItem, PersistedChatMessage } from '../../types/dayrhythm';
import { ChatMessageExtras } from './ChatMessageExtras';
import { ChatMessageList } from './ChatMessageList';
import { MemoryChips } from './MemoryChips';
import { MemorySuggestionChip } from './MemorySuggestionChip';

describe('MemorySuggestionChip', () => {
  const noop = vi.fn();

  it('renders pending prompt with حفظ and لأ actions', () => {
    const html = renderToStaticMarkup(
      React.createElement(MemorySuggestionChip, {
        prompts: ['أفتكر: «القهوة قبل العصر بس»؟'],
        status: 'pending',
        onAccept: noop,
        onDismiss: noop,
      }),
    );
    expect(html).toContain('أفتكر: «القهوة قبل العصر بس»؟');
    expect(html).toContain('حفظ');
    expect(html).toContain('لأ');
  });

  it('offers استبدال when a near-duplicate match is supplied', () => {
    const html = renderToStaticMarkup(
      React.createElement(MemorySuggestionChip, {
        prompts: ['أفتكر: «القهوة قبل العصر فقط»؟'],
        status: 'pending',
        duplicateMatch: { existingId: 'm1', existingText: 'القهوة قبل العصر بس', similarity: 0.78 },
        onAccept: noop,
        onDismiss: noop,
      }),
    );
    expect(html).toContain('استبدال');
    expect(html).toContain('مشابه لذكرى محفوظة');
    expect(html).toContain('القهوة قبل العصر بس');
  });

  it('shows setting conflict badge when live settings disagree', () => {
    const html = renderToStaticMarkup(
      React.createElement(MemorySuggestionChip, {
        prompts: ['أفتكر: «وزني 95 كيلو»؟'],
        status: 'pending',
        settingConflict: { settingKey: 'weightKg', labelAr: SETTING_CONFLICT_LABEL_AR },
        onAccept: noop,
        onDismiss: noop,
      }),
    );
    expect(html).toContain(SETTING_CONFLICT_LABEL_AR);
  });
});

describe('MemoryChips conflict indicator & ChatMessageExtras memories-used line', () => {
  it('marks conflicting rules with «يتعارض مع إعداداتك» in MemoryChips', () => {
    const memories: MemoryItem[] = [
      { id: 'w1', category: 'general', ruleText: 'وزني 95 كيلو', source: 'user' },
      { id: 'ok', category: 'general', ruleText: 'القهوة قبل العصر بس', source: 'user' },
    ];
    const html = renderToStaticMarkup(
      React.createElement(MemoryChips, {
        memories,
        liveSettings: { weightKg: 80 },
        onDeleteMemory: vi.fn(),
        onOpenLifeProfile: vi.fn(),
      }),
    );
    expect(html).toContain(SETTING_CONFLICT_LABEL_AR);
    expect(html).toContain('القهوة قبل العصر بس');
  });

  it('renders the memories-used line in ChatMessageExtras when memories were retrieved for the turn', () => {
    const query = 'عايز أشرب قهوة العصر';
    retrieveRelevantMemories(query, undefined, 6, [
      { id: 'c1', ruleText: 'القهوة قبل العصر بس', source: 'user' },
    ]);
    const userMsg: PersistedChatMessage = {
      id: 'u1', role: 'user', mode: 'chat', text: query, createdAtIso: '2026-12-23T12:00:00Z',
    };
    const modelMsg: PersistedChatMessage = {
      id: 'm1', role: 'model', mode: 'chat', provider: 'cloud', text: 'الأفضل قبل العصر.', createdAtIso: '2026-12-23T12:00:02Z',
    };
    const html = renderToStaticMarkup(
      React.createElement(ChatMessageExtras, {
        message: modelMsg,
        visibleMessages: [userMsg, modelMsg],
        userCoords: { lat: 30.04, lng: 31.23 },
      }),
    );
    expect(html).toContain('ذكريات مستخدمة');
    expect(html).toContain('<bdi dir="ltr">1</bdi>');
  });

  it('passes liveSettings from lifeProfile in ChatMessageList so conflict warning renders', () => {
    const modelMsg: PersistedChatMessage = {
      id: 'm-conflict',
      role: 'model',
      mode: 'chat',
      provider: 'cloud',
      text: 'سأحفظ هذا؟',
      pendingProposal: {
        summaryAr: 'حفظ الوزن',
        status: 'pending',
        actions: [],
        memoryActions: [{ operation: 'add', category: 'general', ruleText: 'وزني 95 كيلو' }],
      },
    };
    const html = renderToStaticMarkup(
      React.createElement(ChatMessageList, {
        visibleMessages: [modelMsg],
        loading: false,
        streamingMsgId: null,
        streamStatusText: '',
        scrollContainerRef: { current: null },
        threadEndRef: { current: null },
        onScroll: vi.fn(),
        onStreamGrow: vi.fn(),
        language: 'ar',
        activeLocation: { id: 'cairo', nameAr: 'القاهرة', nameEn: 'Cairo', lat: 30.04, lng: 31.23, tzOffsetHours: 2, timeZone: 'Africa/Cairo' },
        lifeProfile: { ...DEFAULT_LIFE_PROFILE, weightKg: 80 },
        memoriesCount: 0,
        needsAuth: false,
        userCoords: { lat: 30.04, lng: 31.23 },
        executingProposalId: null,
        onRetryMessage: vi.fn(),
        onConfirmProposal: vi.fn(),
        onCancelProposal: vi.fn(),
      }),
    );
    expect(html).toContain(SETTING_CONFLICT_LABEL_AR);
  });
});
