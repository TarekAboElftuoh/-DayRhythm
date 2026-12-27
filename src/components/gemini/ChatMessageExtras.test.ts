import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { PersistedChatMessage } from '../../types/dayrhythm';
import { getUsedMemoriesForQuery } from '../../ai/memoryStore';
import { appliedRulesForProposal, ChatMessageExtras } from './ChatMessageExtras';

vi.mock('../../ai/memoryStore', () => ({
  getUsedMemoriesForQuery: vi.fn(() => []),
}));

const mockedUsedMemories = vi.mocked(getUsedMemoriesForQuery);
const baseCoords = { lat: 30.0444, lng: 31.2357 };

describe('ChatMessageExtras — Idea 7 ("ليه؟" rationale disclosure)', () => {
  it('derives clear Arabic rules for schedule, medication, settings, and memory proposals', () => {
    expect(
      appliedRulesForProposal({
        summaryAr: 'إضافة جلسة',
        status: 'pending',
        actions: [{ operation: 'create', title: 'مذاكرة', startTime24: '14:00', durationMinutes: 30 }],
      }),
    ).toEqual([expect.stringContaining('أوقات الصلاة والنوم')]);

    expect(
      appliedRulesForProposal({
        summaryAr: 'تعديل جرعة وإعداد',
        status: 'pending',
        actions: [],
        medicationActions: [{ operation: 'mark_taken', medicationId: 'm1', name: 'فيتامين د' }],
        appSettings: { sunMode: true },
      }),
    ).toEqual([
      expect.stringContaining('مواعيد الجرعات وسياسة الصيام'),
      expect.stringContaining('حماية إعدادات الصلاة'),
    ]);
  });

  it('hides "ليه؟" when no memories were used even if pendingProposal exists', () => {
    mockedUsedMemories.mockReturnValue([]);
    const userMsg: PersistedChatMessage = {
      id: 'u1',
      role: 'user',
      mode: 'chat',
      text: 'ضيف جلسة قراءة العصر',
      createdAtIso: '2026-12-23T12:00:00Z',
    };
    const modelMsg: PersistedChatMessage = {
      id: 'm1',
      role: 'model',
      mode: 'chat',
      text: 'اقترحت جلسة قراءة بعد العصر.',
      createdAtIso: '2026-12-23T12:00:02Z',
      pendingProposal: {
        summaryAr: 'جلسة قراءة',
        status: 'pending',
        actions: [{ operation: 'create', title: 'قراءة', startTime24: '15:30', durationMinutes: 30 }],
      },
    };

    const html = renderToStaticMarkup(
      React.createElement(ChatMessageExtras, {
        message: modelMsg,
        visibleMessages: [userMsg, modelMsg],
        userCoords: baseCoords,
      }),
    );

    expect(html).not.toContain('ليه؟');
  });

  it('renders an RTL 44px "ليه؟" disclosure button only when memories were actually used', () => {
    mockedUsedMemories.mockReturnValue([
      { id: 'mem-1', kind: 'preference', text: 'يفضل القراءة بعد العصر', createdAtIso: '2026-12-20T00:00:00Z' } as never,
    ]);
    const userMsg: PersistedChatMessage = {
      id: 'u1',
      role: 'user',
      mode: 'chat',
      text: 'ضيف جلسة قراءة العصر',
      createdAtIso: '2026-12-23T12:00:00Z',
    };
    const modelMsg: PersistedChatMessage = {
      id: 'm1',
      role: 'model',
      mode: 'chat',
      text: 'اقترحت جلسة قراءة بعد العصر.',
      createdAtIso: '2026-12-23T12:00:02Z',
      pendingProposal: {
        summaryAr: 'جلسة قراءة',
        status: 'pending',
        actions: [{ operation: 'create', title: 'قراءة', startTime24: '15:30', durationMinutes: 30 }],
      },
    };

    const html = renderToStaticMarkup(
      React.createElement(ChatMessageExtras, {
        message: modelMsg,
        visibleMessages: [userMsg, modelMsg],
        userCoords: baseCoords,
      }),
    );

    expect(html).toContain('ليه؟');
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('min-h-[44px]');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('backdrop-filter');
    mockedUsedMemories.mockReturnValue([]);
  });

  it('gives web sources a 44px target and cuts an unbreakable title inside the bubble', () => {
    const html = renderToStaticMarkup(React.createElement(ChatMessageExtras, {
      message: { id: 'm2', role: 'model', mode: 'search', text: 'x', sources: [{ title: 'https://a.example/' + 'x'.repeat(200), uri: 'https://a.example' }] },
      visibleMessages: [], userCoords: baseCoords,
    }));
    expect(html).toMatch(/<a [^>]*class="[^"]*min-h-\[44px\][^"]*max-w-full/);
    expect(html).toMatch(/<bdi class="min-w-0 truncate">https/);
  });
});
