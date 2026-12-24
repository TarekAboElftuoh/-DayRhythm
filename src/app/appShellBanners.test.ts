import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { AppShellBanners } from './AppShellBanners';
import type { AppControllerModel } from './useAppController';

const render = (over: Record<string, unknown>) => renderToStaticMarkup(createElement(AppShellBanners, {
  a: {
    activeTimeZone: 'Africa/Cairo', authUser: { uid: 'u1' }, needsAuth: false, googleLinkState: 'online', googleLastSyncedIso: '',
    gmailLastSyncedIso: '', queuedGoogleOpsCount: 0, failedGoogleOps: [], dismissFailedGoogleOp: vi.fn(), retryFailedGoogleOp: vi.fn(), ...over,
  } as unknown as AppControllerModel,
}));

describe('AppShellBanners', () => {
  it.each(['online', 'unlinked', 'revoked', 'offline'])('shows nothing about the Google session or offline duplicate when it is %s', (googleLinkState) => {
    expect(render({ googleLinkState })).toBe('');
  });

  it('renders an actionable sync button for unsynced edits', () => {
    const html = render({ googleLinkState: 'unlinked', queuedGoogleOpsCount: 2 });
    expect(html).toContain('<button');
    expect(html).toContain('لم تُزامن بعد');
    expect(html).toContain('مزامنة الآن');
    expect(html).not.toContain('تجديد');
  });

  const failed = [{ id: 'f1', kind: 'calendar', actions: [{ title: 'موعد' }], status: 400, errorMessage: 'x' }];
  it.each([
    ['pending', { queuedGoogleOpsCount: 2 }, 'مزامنة الآن'],
    ['failed', { failedGoogleOps: failed }, 'إعادة المحاولة'],
  ])('mounts the %s banner inside the height reveal', (_name, over, label) => {
    const html = render(over);
    expect(html).toMatch(/^<div class="overflow-hidden"/);
    expect(html).toContain(label);
    expect(html).not.toMatch(/transition-all|backdrop-filter|backdrop-blur/);
  });

  it('keeps a 44px sync button and reveals the queue error', () => {
    const html = render({ queuedGoogleOpsCount: 1, pendingQueueError: 'تعذرت' });
    expect(html).toContain('min-h-[44px]');
    expect(html).toContain('role="status"');
  });
});
