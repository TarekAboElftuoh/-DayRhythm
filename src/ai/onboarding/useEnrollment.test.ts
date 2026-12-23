import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VoiceEnrollView } from '../../components/settings/localAi/VoiceEnrollStep';
import { releaseAiAccount, switchAiAccount } from '../memory/accountScope';
import { AI_EVENTS, type AiVoiceprintStatus } from '../native/aiBridgeTypes';
import { ENROLL_PHRASES, SHORTCUT_SLOTS } from './enrollmentScript';
import { createEnrollment, SAMPLE_TIMEOUT_MS } from './useEnrollment';

type Sent = { op: string; uid: string; sampleIdx?: number };

function setup(uid: string) {
  const sent: Sent[] = [];
  const win = Object.assign(new EventTarget(), {
    DayRhythmAi: { postMessage: (raw: string) => { sent.push(JSON.parse(raw) as Sent); } },
  });
  vi.stubGlobal('window', win);
  switchAiAccount(uid, () => () => undefined);
  const enrollment = createEnrollment();
  const detach = enrollment.attach();
  const reply = (detail: Partial<AiVoiceprintStatus>) => win.dispatchEvent(new CustomEvent(AI_EVENTS.voiceprintStatus, {
    detail: { uid, enrolledCount: 0, ready: false, ...detail },
  }));
  return { enrollment, detach, reply, ops: () => sent.filter((m) => m.op.startsWith('vp.')) };
}

afterEach(() => {
  releaseAiAccount();
  switchAiAccount('', () => () => undefined);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('voice enrollment', () => {
  it('asks the mic for nothing while voice control is gated', () => {
    const html = renderToStaticMarkup(React.createElement(VoiceEnrollView, {
      available: false, phase: 'idle', sampleIdx: 0, onRecord: vi.fn(), onNext: vi.fn(),
    }));
    expect(html).toContain('قريباً');
    expect(html).not.toContain('سجّل');
    const signedOut = setup('');
    signedOut.enrollment.record();
    expect(signedOut.ops()).toEqual([]);
  });

  it('repeats only a bad sample and ignores another account', () => {
    const { enrollment, reply, ops } = setup('uid-a');
    enrollment.record();
    reply({ uid: 'uid-b', enrolledCount: 1 });
    expect(enrollment.getState()).toMatchObject({ phase: 'recording', sampleIdx: 0 });
    reply({ error: 'الصوت فيه دوشة' });
    expect(enrollment.getState()).toEqual({ phase: 'idle', sampleIdx: 0, error: 'الصوت فيه دوشة' });
    enrollment.record();
    reply({ enrolledCount: 1 });
    expect(enrollment.getState()).toEqual({ phase: 'idle', sampleIdx: 1 });
    expect(ops().map((m) => m.sampleIdx)).toEqual([0, 0]);
  });

  it('cancels a half-done enrollment and keeps a finished one', () => {
    const half = setup('uid-a');
    half.enrollment.record();
    half.detach();
    expect(half.ops().map((m) => m.op)).toEqual(['vp.enroll', 'vp.cancel']);

    const full = setup('uid-a');
    ENROLL_PHRASES.forEach((_, index) => {
      full.enrollment.record();
      full.reply({ enrolledCount: index + 1 });
    });
    expect(full.enrollment.getState().phase).toBe('done');
    full.detach();
    expect(full.ops().some((m) => m.op !== 'vp.enroll')).toBe(false);
  });

  it('wipes state on an account switch and cancels under the old uid', () => {
    const { enrollment, reply, ops } = setup('uid-a');
    enrollment.record();
    reply({ enrolledCount: 1 });
    enrollment.record();
    switchAiAccount('uid-b', () => () => undefined);
    expect(enrollment.getState()).toEqual({ phase: 'idle', sampleIdx: 0 });
    expect(ops().at(-1)).toMatchObject({ op: 'vp.cancel', uid: 'uid-a' });
    enrollment.record();
    expect(ops().at(-1)?.op).toBe('vp.cancel');
  });

  it('lets the user retry when the mic never answers', () => {
    vi.useFakeTimers();
    const { enrollment } = setup('uid-a');
    enrollment.record();
    vi.advanceTimersByTime(SAMPLE_TIMEOUT_MS);
    expect(enrollment.getState().phase).toBe('idle');
    expect(enrollment.getState().error).toBeTruthy();
  });

  it('offers shortcuts the offline router can replay', () => {
    expect(SHORTCUT_SLOTS.length).toBeGreaterThanOrEqual(3);
    expect(SHORTCUT_SLOTS.every((slot) => slot.command.tool === 'confirmed_proposal')).toBe(true);
  });
});
