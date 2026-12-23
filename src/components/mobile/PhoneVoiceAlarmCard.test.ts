import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { VoiceAlarmState } from '../../services/voiceAlarmBridge';
import {
  getActiveEnrollCommand,
  isEnrollmentComplete,
  type VoiceEnrollmentController,
} from './useVoiceEnrollment';
import { PhoneVoiceAlarmCard } from './PhoneVoiceAlarmCard';

function makeState(patch: Partial<VoiceAlarmState> = {}): VoiceAlarmState {
  return {
    v: 1,
    supported: true,
    mic: 'granted',
    model: 'ready',
    enrolled: false,
    needsReenroll: false,
    phase: 'idle',
    counts: { done: 0, snooze: 0, dismiss: 0 },
    ...patch,
  };
}

function makeController(
  state: VoiceAlarmState | null,
  overrides: Partial<VoiceEnrollmentController> = {},
): VoiceEnrollmentController {
  const counts = state?.counts ?? { done: 0, snooze: 0, dismiss: 0 };
  return {
    visible: Boolean(state?.supported),
    state,
    enrolling: false,
    confirmDelete: false,
    activeCommand: getActiveEnrollCommand(counts),
    allRecorded: isEnrollmentComplete(counts),
    startEnroll: vi.fn(),
    cancelEnroll: vi.fn(),
    recordSample: vi.fn(),
    finishEnroll: vi.fn(),
    requestMic: vi.fn(),
    openSystemSettings: vi.fn(),
    downloadModel: vi.fn(),
    requestDelete: vi.fn(),
    cancelDelete: vi.fn(),
    confirmDeleteVoiceprint: vi.fn(),
    ...overrides,
  };
}

function render(state: VoiceAlarmState, overrides: Partial<VoiceEnrollmentController> = {}): string {
  return renderToStaticMarkup(createElement(PhoneVoiceAlarmCard, { controller: makeController(state, overrides) }));
}

describe('PhoneVoiceAlarmCard (Track C)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('stays completely hidden when native bridge is absent or unsupported', () => {
    vi.stubGlobal('window', new EventTarget());
    expect(renderToStaticMarkup(createElement(PhoneVoiceAlarmCard))).toBe('');

    const unsupportedHtml = renderToStaticMarkup(
      createElement(PhoneVoiceAlarmCard, {
        controller: makeController(makeState({ supported: false })),
      }),
    );
    expect(unsupportedHtml).toBe('');
  });

  it('renders off state with manual-only medication notice and enroll action', () => {
    const html = renderToStaticMarkup(
      createElement(PhoneVoiceAlarmCard, {
        controller: makeController(makeState()),
      }),
    );
    expect(html).toContain('صوتي للمنبهات');
    expect(html).toContain('يدوي فقط');
    expect(html).toContain('بصمة صوتك متشفّرة على الموبايل ده بس');
    expect(html).toContain('سجّل صوتي');
  });

  it('renders 5-sample guided enrollment progress and error reason cleanly', () => {
    const html = renderToStaticMarkup(
      createElement(PhoneVoiceAlarmCard, {
        controller: makeController(
          makeState({
            phase: 'recording',
            counts: { done: 5, snooze: 3, dismiss: 0 },
            error: 'too_noisy',
          }),
          { enrolling: true },
        ),
      }),
    );
    expect(html).toContain('تم');
    expect(html).toContain('تأجيل');
    expect(html).toContain('إلغاء');
    expect(html).toContain('<bdi dir="ltr" class="font-mono-tabular text-xs font-semibold text-ink">3/5</bdi>');
    expect(html).toContain('في ضوضاء عالية');
    expect(html).toContain('جاري التسجيل...');
  });

  it('renders save action once all 3 commands reach 5 samples', () => {
    const html = renderToStaticMarkup(
      createElement(PhoneVoiceAlarmCard, {
        controller: makeController(
          makeState({ counts: { done: 5, snooze: 5, dismiss: 5 } }),
          { enrolling: true },
        ),
      }),
    );
    expect(html).toContain('حفظ بصمة صوتي');
    expect(html).toContain('اكتملت كل العينات');
  });

  it('calls an enrolled voice a trial until native says commands are live', () => {
    const trial = render(makeState({ enrolled: true }));
    expect(trial).toContain('وضع تجريبي');
    expect(trial).toContain('مش بيتنفّذ');
    expect(trial).not.toContain('جاهز');

    const live = render(makeState({ enrolled: true, testMode: false }));
    expect(live).toContain('جاهز');
    expect(live).not.toContain('وضع تجريبي');
    expect(live).not.toContain('مش بيتنفّذ');
  });

  it.each<Partial<VoiceAlarmState>>([
    { mic: 'blocked' }, { mic: 'denied' }, { model: 'error' }, { model: 'missing' },
    { model: 'downloading', modelPct: 10 }, { mic: 'blocked', model: 'error' },
  ])('keeps delete available for a stored voiceprint (%o)', (patch) => {
    // Native sends enrolled and needsReenroll as separate states, never both.
    for (const stored of [{ enrolled: true }, { needsReenroll: true }]) {
      expect(render(makeState({ ...stored, ...patch }))).toContain('امسح بصمتي');
      const confirming = render(makeState({ ...stored, ...patch }), { confirmDelete: true });
      expect(confirming).toContain('تأكيد المسح');
      expect(confirming).not.toContain('امسح بصمتي');
    }
    expect(render(makeState(patch))).not.toContain('امسح بصمتي');
  });

  it('asks for a denied mic with one button only', () => {
    for (const stored of [{}, { enrolled: true }, { needsReenroll: true }]) {
      const html = render(makeState({ ...stored, mic: 'denied' }));
      expect(html).toContain('السماح بالمايك');
      expect(html).not.toContain('سجّل صوتي');
      expect(html).not.toContain('سجّل من جديد');
    }
  });

  it('shows the card title once in every voiceprint state', () => {
    for (const patch of [{}, { enrolled: true }, { needsReenroll: true }, { enrolled: true, testMode: false as const }]) {
      expect(render(makeState(patch)).split('صوتي للمنبهات')).toHaveLength(2);
    }
    expect(render(makeState())).toContain('لسه مش متسجّل');
  });

  it('swaps idle actions for the steps and keeps the error line reserved', () => {
    const idle = render(makeState({ enrolled: true }));
    expect(idle).toContain('سجّل من جديد');
    expect(idle).not.toContain('انطق الكلمة بوضوح');
    for (const error of [undefined, 'too_noisy'] as const) {
      const html = render(makeState({ enrolled: true, error }), { enrolling: true });
      expect(html).toContain('min-h-9');
      expect(html).not.toContain('سجّل من جديد');
      expect(html).not.toContain('امسح بصمتي');
    }
  });

  it('does not offer recording while the mic is blocked or the model failed', () => {
    expect(render(makeState({ enrolled: true, mic: 'blocked' }))).not.toContain('سجّل من جديد');
    expect(render(makeState({ enrolled: true, model: 'error' }))).not.toContain('سجّل من جديد');
  });

  it('renders enrolled state, re-enroll, delete confirmation, model download, and blocked mic', () => {
    const readyHtml = renderToStaticMarkup(
      createElement(PhoneVoiceAlarmCard, {
        controller: makeController(makeState({ enrolled: true }), { confirmDelete: true }),
      }),
    );
    expect(readyHtml).toContain('وضع تجريبي');
    expect(readyHtml).toContain('سجّل من جديد');
    expect(readyHtml).toContain('تأكيد المسح');
    expect(readyHtml).toContain('يدوي فقط');

    const dlHtml = renderToStaticMarkup(
      createElement(PhoneVoiceAlarmCard, {
        controller: makeController(makeState({ model: 'downloading', modelPct: 42 })),
      }),
    );
    expect(dlHtml).toContain('42%');
    expect(dlHtml).toContain('جاري تحميل النموذج المحلي');

    const blockedHtml = renderToStaticMarkup(
      createElement(PhoneVoiceAlarmCard, {
        controller: makeController(makeState({ mic: 'blocked' })),
      }),
    );
    expect(blockedHtml).toContain('فتح إعدادات التطبيق');

    const reenrollHtml = renderToStaticMarkup(
      createElement(PhoneVoiceAlarmCard, {
        controller: makeController(makeState({ needsReenroll: true })),
      }),
    );
    expect(reenrollHtml).toContain('يحتاج إعادة تسجيل');
    expect(reenrollHtml).toContain('سجّل من جديد');
  });
});
