import type React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const stateSlots: unknown[] = [];
let cursor = 0;

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  const useState = <T,>(init: T | (() => T)) => {
    const index = cursor++;
    if (!(index in stateSlots)) {
      stateSlots[index] = typeof init === 'function' ? (init as () => T)() : init;
    }
    const setState = (next: T | ((prev: T) => T)) => {
      stateSlots[index] = typeof next === 'function' ? (next as (prev: T) => T)(stateSlots[index] as T) : next;
    };
    return [stateSlots[index] as T, setState] as const;
  };
  return { ...actual, default: { ...actual, useState }, useState };
});

const authMocks = vi.hoisted(() => ({
  getToken: vi.fn<() => string | null>(() => null),
  signIn: vi.fn<() => Promise<{ accessToken: string } | null>>(async () => null),
  isPermanentLinkAvailable: vi.fn(() => false),
  readQueue: vi.fn(() => []),
}));

vi.mock('../../services/googleCalendarAuth', () => ({
  getCalendarAccessToken: authMocks.getToken,
  signInWithGoogleCalendar: authMocks.signIn,
}));
vi.mock('../../services/googleOfflineAccess', () => ({
  isPermanentLinkAvailable: authMocks.isPermanentLinkAvailable,
}));
vi.mock('../../utils/appHelpers/googleActions', () => ({
  readGoogleOfflineQueue: authMocks.readQueue,
}));
vi.mock('./CloudBackupSection', () => ({ CloudBackupSection: () => null }));
vi.mock('./SettingsCard', () => ({ SettingsCard: ({ children }: { children?: React.ReactNode }) => children ?? null }));
vi.mock('framer-motion', () => ({
  AnimatePresence: ({ children }: { children?: React.ReactNode }) => children ?? null,
  useReducedMotion: () => true,
  m: { p: (props: Record<string, unknown>) => ({ type: 'p', props }) },
}));

import { AccountSection } from './AccountSection';

type AnyNode = { type?: unknown; props?: Record<string, unknown> };

function collectNodes(node: unknown, out: AnyNode[] = []): AnyNode[] {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const child of node) collectNodes(child, out);
    return out;
  }
  const el = node as AnyNode;
  out.push(el);
  if (el.props?.children !== undefined) collectNodes(el.props.children, out);
  return out;
}

function renderAccount(onSignIn?: () => Promise<void>) {
  cursor = 0;
  return AccountSection({
    calendarConnected: true,
    onSignIn,
    onSignOut: vi.fn(),
    googleDriveSynced: false,
    isSyncingGoogleDrive: false,
  }) as unknown;
}

function findSyncButton(tree: unknown) {
  return collectNodes(tree).find(
    (n) => typeof n.props?.onClick === 'function' && n.props?.variant !== 'danger',
  );
}

function findAlertText(tree: unknown): string | undefined {
  const alert = collectNodes(tree).find((n) => n.props?.role === 'alert');
  return typeof alert?.props?.children === 'string' ? alert.props.children : undefined;
}

describe('AccountSection Google renewal error feedback', () => {
  beforeEach(() => {
    stateSlots.length = 0;
    cursor = 0;
    authMocks.getToken.mockReturnValue(null);
    authMocks.isPermanentLinkAvailable.mockReturnValue(false);
    authMocks.readQueue.mockReturnValue([]);
  });

  it('shows an inline Arabic error in the signed-in layout when renewal rejects', async () => {
    const onSignIn = vi.fn(async () => { throw new Error('تم إلغاء نافذة تسجيل الدخول'); });
    const initial = renderAccount(onSignIn);
    const syncBtn = findSyncButton(initial);
    expect(syncBtn).toBeDefined();

    await (syncBtn?.props?.onClick as () => Promise<void>)();
    const after = renderAccount(onSignIn);
    expect(findAlertText(after)).toBe('تم إلغاء نافذة تسجيل الدخول');
  });

  it('shows an inline Arabic error when renewal finishes without restoring a token', async () => {
    const onSignIn = vi.fn(async () => undefined);
    const initial = renderAccount(onSignIn);
    const syncBtn = findSyncButton(initial);
    expect(syncBtn).toBeDefined();

    await (syncBtn?.props?.onClick as () => Promise<void>)();
    const after = renderAccount(onSignIn);
    expect(findAlertText(after)).toContain('تعذر تجديد جلسة Google');
  });
});
