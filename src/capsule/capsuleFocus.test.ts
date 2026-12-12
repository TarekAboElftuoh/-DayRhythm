import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FocusSession } from '../types/rhythm/waveOne';
import { resolveCapsuleFocus } from './capsuleFocus';
import { CapsuleFocusRow } from './CapsuleFocusRow';
import { EMPTY_STATE, type CapsuleState } from './capsuleModel';
import { DesktopCapsule } from './DesktopCapsule';

const host = vi.hoisted(() => ({ state: undefined as unknown, nowMs: 0 }));

vi.mock('./useCapsuleHost', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./useCapsuleHost')>()),
  useCapsuleHost: () => ({ state: host.state, nowMs: host.nowMs, docVisible: true, isSun: false }),
}));

const NOW = 1_700_000_000_000;
const session: FocusSession = {
  id: 'f1',
  block: { blockId: 'b1', dateKey: '2026-12-12' },
  title: 'مراجعة الدرس',
  plannedMinutes: 25,
  elapsedMinutes: 10,
  startedAtMs: NOW - 10 * 60_000,
  updatedAtMs: NOW,
  endsAtMs: NOW + 15 * 60_000,
  phase: 'running',
};

function renderCapsule(focusSession?: FocusSession | null) {
  const state: CapsuleState = { ...EMPTY_STATE, focusSession };
  host.state = state;
  host.nowMs = NOW;
  return renderToStaticMarkup(React.createElement(DesktopCapsule));
}

type ElementProps = { children?: React.ReactNode; onClick?: () => void };

function findButtons(node: React.ReactNode): React.ReactElement<ElementProps>[] {
  if (Array.isArray(node)) return node.flatMap(findButtons);
  if (!React.isValidElement<ElementProps>(node)) return [];
  return node.type === 'button' ? [node] : findButtons(node.props.children);
}

function clickAll(paused: boolean) {
  const postMessage = vi.fn();
  vi.stubGlobal('window', { chrome: { webview: { postMessage } } });
  const focus = resolveCapsuleFocus({ ...session, phase: paused ? 'paused' : 'running' }, NOW);
  const row = CapsuleFocusRow({ focus: focus!, divider: '' });
  findButtons(row).forEach((button) => button.props.onClick?.());
  return postMessage.mock.calls.map(([raw]) => JSON.parse(raw as string));
}

afterEach(() => vi.unstubAllGlobals());

describe('capsule focus', () => {
  it('advances elapsed while running, freezes while paused, and stops at the target end', () => {
    expect(resolveCapsuleFocus(session, NOW + 2.5 * 60_000)?.elapsedMinutes).toBe(12);
    expect(resolveCapsuleFocus({ ...session, phase: 'paused', endsAtMs: null }, NOW + 600_000)?.elapsedMinutes).toBe(10);
    const overrun = resolveCapsuleFocus(session, NOW + 3 * 3_600_000);
    expect(overrun?.elapsedMinutes).toBe(25);
    expect(overrun?.progressPct).toBe(100);
  });

  it('rejects finished sessions and unusable numbers', () => {
    expect(resolveCapsuleFocus({ ...session, phase: 'finished' }, NOW)).toBeNull();
    expect(resolveCapsuleFocus({ ...session, plannedMinutes: 0 }, NOW)).toBeNull();
    expect(resolveCapsuleFocus({ ...session, elapsedMinutes: Number.NaN }, NOW)).toBeNull();
    expect(resolveCapsuleFocus({ ...session, elapsedMinutes: -1 }, NOW)).toBeNull();
    expect(resolveCapsuleFocus(null, NOW)).toBeNull();
  });

  it('renders the bound block with elapsed vs planned time and controls', () => {
    const html = renderCapsule(session);
    expect(html).toContain('مراجعة الدرس');
    expect(html).toContain('<bdi dir="ltr">10 / 25</bdi>');
    expect(html).toContain('إيقاف');
    expect(html).toContain('<bdi dir="ltr">+5</bdi>');
    expect(html).toContain('تم');
    expect(html).not.toContain('backdrop-');
    expect(html).not.toContain('transition-all');
    expect(renderCapsule({ ...session, phase: 'paused', endsAtMs: null })).toContain('استئناف');
  });

  it('keeps the idle capsule markup unchanged without an active session', () => {
    const idle = renderCapsule(undefined);
    expect(idle).toContain('role="button"');
    expect(idle).not.toContain('<button');
    expect(renderCapsule(null)).toBe(idle);
    expect(renderCapsule({ ...session, phase: 'finished' })).toBe(idle);
  });

  it('emits NativeFocusAction messages for Pause, Resume, +5 and Done', () => {
    const running = clickAll(false);
    expect(running.map((m) => m.action)).toEqual(['focus_pause', 'focus_extend_5', 'focus_complete']);
    for (const message of running) {
      expect(message).toEqual({
        type: 'capsule-focus-action',
        action: message.action,
        actionId: expect.any(String),
        sessionId: 'f1',
      });
    }
    expect(new Set(running.map((m) => m.actionId)).size).toBe(3);
    expect(clickAll(true)[0].action).toBe('focus_resume');
  });
});
