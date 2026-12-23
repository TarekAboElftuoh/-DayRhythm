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
    expect(html).toContain('اكتملت العينات الثلاث');
  });

  it('renders ready state, re-enroll, delete confirmation, model download, and blocked mic', () => {
    const readyHtml = renderToStaticMarkup(
      createElement(PhoneVoiceAlarmCard, {
        controller: makeController(makeState({ enrolled: true }), { confirmDelete: true }),
      }),
    );
    expect(readyHtml).toContain('جاهز');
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
        controller: makeController(makeState({ enrolled: true, needsReenroll: true })),
      }),
    );
    expect(reenrollHtml).toContain('يحتاج إعادة تسجيل');
    expect(reenrollHtml).toContain('سجّل من جديد');
  });
});
