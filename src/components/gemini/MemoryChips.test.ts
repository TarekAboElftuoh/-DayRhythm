import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearDismissedSuggestions, getDismissedSuggestions } from '../../ai/memory/dismissedSuggestions';
import type { DayTask, GeoLocation, GoogleCalendarEventItem, LifeProfile, MemoryItem, PendingProposal } from '../../types/dayrhythm';
import { AssistantHeader } from './AssistantHeader';
import { isMemoryOnlyProposal, MemoryChips, MemorySuggestionChips } from './MemoryChips';
import { ProposalFooterActions } from './ProposalConfirmParts';
import { TodayGlance } from './TodayGlance';

const capturedGlassButtons: Array<{ html: string; onClick?: () => void }> = [];

vi.mock('../ui/GlassButton', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../ui/GlassButton')>();
  const Wrapped = React.forwardRef<HTMLButtonElement, React.ComponentProps<typeof actual.GlassButton>>((props, ref) => {
    const el = React.createElement(actual.GlassButton, { ...props, ref });
    capturedGlassButtons.push({
      html: renderToStaticMarkup(el),
      onClick: props.onClick ? () => (props.onClick as (e: unknown) => void)({}) : undefined,
    });
    return el;
  });
  return { ...actual, GlassButton: Wrapped };
});

const BASE_LOCATION: GeoLocation = {
  id: 'cairo', nameAr: 'القاهرة', nameEn: 'Cairo', lat: 30.0444, lng: 31.2357, timeZone: 'Africa/Cairo', tzOffsetHours: 2,
};

const BASE_PROFILE = {
  weightKg: 75, cupSizeMl: 250, sleepTargetMinutes: 450, currentTimeZone: 'Africa/Cairo',
} as unknown as LifeProfile;

function makeProposal(overrides: Partial<PendingProposal> = {}): PendingProposal {
  return {
    summaryAr: 'حفظ قاعدة ذاكرة', actions: [], status: 'pending',
    memoryActions: [{ operation: 'add', category: 'general', ruleText: 'القهوة قبل العصر بس' }],
    ...overrides,
  };
}

describe('isMemoryOnlyProposal', () => {
  it('returns true when proposal has only memory actions', () => {
    expect(isMemoryOnlyProposal(makeProposal())).toBe(true);
  });

  it('returns false when proposal has other actions or settings', () => {
    expect(isMemoryOnlyProposal(makeProposal({ memoryActions: [] }))).toBe(false);
    expect(isMemoryOnlyProposal(makeProposal({ taskActions: [{ operation: 'create', title: 'مراجعة' }] }))).toBe(false);
    expect(isMemoryOnlyProposal(makeProposal({ appSettings: { sunMode: true } }))).toBe(false);
  });
});

describe('MemorySuggestionChips', () => {
  const noop = vi.fn();

  beforeEach(() => {
    clearDismissedSuggestions();
    capturedGlassButtons.length = 0;
  });

  it('renders pending add suggestion with حفظ and لأ actions', () => {
    const html = renderToStaticMarkup(
      React.createElement(MemorySuggestionChips, {
        msgId: 'm1',
        proposal: makeProposal(),
        isExecuting: false,
        onConfirm: noop,
        onCancel: noop,
      }),
    );
    expect(html).toContain('أفتكر: «القهوة قبل العصر بس»؟');
    expect(html).toContain('حفظ');
    expect(html).toContain('لأ');
  });

  it('renders confirmed and cancelled feedback states calmly', () => {
    const confirmedHtml = renderToStaticMarkup(
      React.createElement(MemorySuggestionChips, { msgId: 'm2', proposal: makeProposal({ status: 'confirmed' }), isExecuting: false, onConfirm: noop, onCancel: noop }),
    );
    expect(confirmedHtml).toContain('تم الحفظ في الذاكرة');

    const cancelledHtml = renderToStaticMarkup(
      React.createElement(MemorySuggestionChips, { msgId: 'm3', proposal: makeProposal({ status: 'cancelled' }), isExecuting: false, onConfirm: noop, onCancel: noop }),
    );
    expect(cancelledHtml).toContain('تم التخطي');
  });

  it('records memory refusal in unified store when لأ is clicked on an add suggestion', () => {
    const onCancel = vi.fn();
    renderToStaticMarkup(
      React.createElement(MemorySuggestionChips, { msgId: 'm-refuse', proposal: makeProposal(), isExecuting: false, onConfirm: noop, onCancel }),
    );
    const refuseBtn = capturedGlassButtons.find((b) => b.html.includes('>لأ<'));
    expect(refuseBtn?.onClick).toBeTypeOf('function');
    refuseBtn?.onClick?.();
    expect(getDismissedSuggestions()).toContain('القهوة قبل العصر بس');
    expect(onCancel).toHaveBeenCalledWith('m-refuse');
  });

  it('cancels remove memory proposals on لأ without recording an add refusal', () => {
    const onCancel = vi.fn();
    renderToStaticMarkup(
      React.createElement(MemorySuggestionChips, {
        msgId: 'm-remove',
        proposal: makeProposal({ memoryActions: [{ operation: 'remove', category: 'general', ruleText: 'القهوة قبل العصر بس' }] }),
        isExecuting: false, onConfirm: noop, onCancel,
      }),
    );
    capturedGlassButtons.find((b) => b.html.includes('>لأ<'))?.onClick?.();
    expect(getDismissedSuggestions()).toEqual([]);
    expect(onCancel).toHaveBeenCalledWith('m-remove');
  });
});

describe('ProposalFooterActions (D8 rejection label)', () => {
  const noop = vi.fn();

  it('renders rejection label instead of rule-save label on cancelled proposals', () => {
    const html = renderToStaticMarkup(
      React.createElement(ProposalFooterActions, {
        proposal: makeProposal({ status: 'cancelled', memoryActions: [], taskActions: [{ operation: 'create', title: 'مهمة' }] }),
        hasSettingsInput: false,
        isExecuting: false,
        confirmDisabled: false,
        correctionSaved: false,
        onConfirmClick: noop,
        onCancelClick: noop,
        onSaveCorrection: noop,
      }),
    );
    expect(html).toContain('لا تقترح هذا مرة أخرى');
    expect(html).not.toContain('حفظ هذا التعديل كقاعدة');
  });
});

describe('MemoryChips & TodayGlance & AssistantHeader', () => {
  const noop = vi.fn();

  it('renders saved memories without bulky add-form inputs', () => {
    const memories: MemoryItem[] = [
      { id: 'mem-1', category: 'sleep', ruleText: 'لا مواعيد بعد 10 مساءً', source: 'user' },
    ];
    const html = renderToStaticMarkup(
      React.createElement(MemoryChips, {
        memories,
        onDeleteMemory: noop,
        onOpenLifeProfile: noop,
      }),
    );
    expect(html).toContain('فاكر عنك');
    expect(html).toContain('لا مواعيد بعد 10 مساءً');
    expect(html).toContain('aria-label="حذف «لا مواعيد بعد 10 مساءً»"');
    expect(html).not.toContain('<input');
  });

  it('caps TodayGlance to 3 upcoming items and omits sign-out controls', () => {
    const future = (hoursAhead: number) => new Date(Date.now() + hoursAhead * 3_600_000).toISOString();
    const events: GoogleCalendarEventItem[] = [
      { id: 'e1', summary: 'اجتماع 1', description: '', start: future(1), end: future(2) },
      { id: 'e2', summary: 'اجتماع 2', description: '', start: future(3), end: future(4) },
    ];
    const tasks: DayTask[] = [
      { id: 't1', listId: 'inbox', title: 'مهمة 1', completed: false, priority: 'medium', subtasks: [], createdAt: 1, updatedAtMs: 1, dueDate: '2099-01-01' },
      { id: 't2', listId: 'inbox', title: 'مهمة 2', completed: false, priority: 'medium', subtasks: [], createdAt: 1, updatedAtMs: 1, dueDate: '2099-01-02' },
    ];
    const html = renderToStaticMarkup(
      React.createElement(TodayGlance, {
        calendarEvents: events,
        pendingTasks: tasks,
        language: 'ar',
        activeLocation: BASE_LOCATION,
        lifeProfile: BASE_PROFILE,
        needsAuth: false,
        isLoggingIn: false,
        loadingEvents: false,
        onSignInClick: noop,
        onRefreshWorkspace: async () => {},
      }),
    );
    expect(html).toContain('النهارده');
    expect(html).toContain('اجتماع 1');
    expect(html).toContain('اجتماع 2');
    expect(html).toContain('مهمة 1');
    expect(html).not.toContain('مهمة 2');
    expect(html).not.toContain('تسجيل الخروج');
  });

  it('renders a single visible panel toggle button on both desktop and mobile', () => {
    const html = renderToStaticMarkup(
      React.createElement(AssistantHeader, {
        geminiStatus: { ok: true, connected: true, status: 'online', model: 'gemini', latencyMs: 100 },
        onProbe: noop,
        onOpenKey: noop,
        panelOpen: false,
        onTogglePanel: noop,
        onReset: noop,
      }),
    );
    expect(html).toContain('aria-label="الذاكرة والنهارده"');
    expect(html).toContain('aria-controls="assistant-context-sheet"');
    expect(html).not.toContain('lg:hidden');
  });
});
