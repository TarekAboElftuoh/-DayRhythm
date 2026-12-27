import { describe, expect, it } from 'vitest';
import {
  canStartPull,
  classifyPull,
  isBlockedPullTarget,
  shouldRefresh,
  shouldResumeRefresh,
  type PullNode,
  type PullNodeStyle,
  type PullStart,
} from './pullGesture';

const ok: PullStart = { isTodayTab: true, scrollTop: 0, touches: 1, dialogOpen: false, blockedTarget: false };

type FakeNode = PullNode & { style: PullNodeStyle };

const node = (
  tagName = 'DIV',
  extra: { attrs?: Record<string, string>; scrollTop?: number; style?: Partial<PullNodeStyle>; parent?: FakeNode } = {}
): FakeNode => ({
  tagName,
  parentElement: extra.parent ?? null,
  scrollTop: extra.scrollTop ?? 0,
  getAttribute: (name) => extra.attrs?.[name] ?? null,
  style: { touchAction: 'auto', position: 'static', ...extra.style },
});

const blocked = (n: FakeNode) => isBlockedPullTarget(n, (x) => x.style);

describe('pull start', () => {
  it('accepts a single finger at the top of Today', () => {
    expect(canStartPull(ok)).toBe(true);
  });

  it.each<[string, Partial<PullStart>]>([
    ['another tab', { isTodayTab: false }],
    ['not at top', { scrollTop: 40 }],
    ['two fingers', { touches: 2 }],
    ['open dialog', { dialogOpen: true }],
    ['inner list', { blockedTarget: true }],
  ])('rejects: %s', (_name, patch) => {
    expect(canStartPull({ ...ok, ...patch })).toBe(false);
  });
});

describe('pull target', () => {
  it('blocks a touch inside a scrolled inner list', () => {
    const list = node('UL', { scrollTop: 30 });
    expect(blocked(node('LI', { parent: list }))).toBe(true);
  });

  it('blocks text fields, sliders, dials and drag items', () => {
    expect(blocked(node('INPUT'))).toBe(true);
    expect(blocked(node('SPAN', { parent: node('DIV', { attrs: { role: 'slider' } }) }))).toBe(true);
    expect(blocked(node('DIV', { style: { touchAction: 'none' } }))).toBe(true);
    expect(blocked(node('DIV', { style: { touchAction: 'pan-y' } }))).toBe(true);
    expect(blocked(node('DIV', { attrs: { contenteditable: 'true' } }))).toBe(true);
  });

  it('blocks fixed overlays and allows plain content', () => {
    expect(blocked(node('DIV', { style: { position: 'fixed' } }))).toBe(true);
    expect(blocked(node('BUTTON', { style: { touchAction: 'manipulation' }, parent: node() }))).toBe(false);
  });
});

describe('pull movement', () => {
  it('ignores a sideways swipe', () => {
    expect(classifyPull(30, 12)).toBe('cancel');
    expect(classifyPull(20, 4)).toBe('cancel');
  });

  it('waits for 12px, then needs 1.5x more vertical than sideways', () => {
    expect(classifyPull(0, 11)).toBe('pending');
    expect(classifyPull(8, 12)).toBe('pulling');
    expect(classifyPull(9, 12)).toBe('cancel');
    expect(classifyPull(0, -20)).toBe('cancel');
  });

  it('does not refresh on a short pull', () => {
    expect(shouldRefresh(71, 100_000, 0)).toBe(false);
  });

  it('holds the 10s cooldown', () => {
    expect(shouldRefresh(90, 109_999, 100_000)).toBe(false);
    expect(shouldRefresh(90, 110_000, 100_000)).toBe(true);
  });

  it('refreshes on a valid pull', () => {
    expect(shouldRefresh(72, 100_000, 0)).toBe(true);
  });
});

describe('resume guard', () => {
  it('lets focus + visibility refresh only once within 5s', () => {
    expect(shouldResumeRefresh(100_000, 0)).toBe(true);
    expect(shouldResumeRefresh(100_020, 100_000)).toBe(false);
    expect(shouldResumeRefresh(105_000, 100_000)).toBe(true);
  });
});
