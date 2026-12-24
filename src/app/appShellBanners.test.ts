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
  it.each(['online', 'unlinked', 'revoked'])('shows nothing about the Google session when it is %s', (googleLinkState) => {
    expect(render({ googleLinkState })).toBe('');
  });

  it('renders an actionable sync button for unsynced edits', () => {
    const html = render({ googleLinkState: 'unlinked', queuedGoogleOpsCount: 2 });
    expect(html).toContain('<button');
    expect(html).toContain('لم تُزامن بعد');
    expect(html).toContain('مزامنة الآن');
    expect(html).not.toContain('تجديد');
  });

  it('still reports being offline', () => expect(render({ googleLinkState: 'offline' })).toContain('لا يوجد اتصال بالإنترنت'));
});
