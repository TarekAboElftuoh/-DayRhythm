import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isWaveTwoQuickAction } from '../app/widgetActionApply';
import type { WidgetNextDoseSummary } from '../types/rhythm/waveTwo';
import { QuickCaptureChips } from './QuickCaptureChips';
import { QuickHealthRow } from './QuickHealthRow';
import {
  chipChoices, readOverlayPayload, resolveQuickHealth, submitQuickCapture, submitQuickDose, submitQuickWater,
} from './quickPayload';

const dose: WidgetNextDoseSummary = {
  medicationId: 'm1', name: 'SecretMed', doseTime24: '20:00', time12h: '8:00 م', occurrenceKey: 'med_m1_x',
  earliestSafeDoseAtMs: null, remainingDoses: 1, taken: false, canUndo: false,
};
const sent: unknown[] = [];
const stubBridge = (accept: (kind: unknown) => boolean, extra: object = {}) => {
  sent.length = 0;
  vi.stubGlobal('window', {
    DayRhythmQuick: {
      enqueueAction: (json: string) => {
        const a: unknown = JSON.parse(json);
        sent.push(a);
        return accept(Reflect.get(a as object, 'kind'));
      },
      ...extra,
    },
  });
};

afterEach(() => vi.unstubAllGlobals());

describe('quick overlay bridge messages', () => {
  it('emits capture, water and dose actions that pass the 2A0 guard', () => {
    stubBridge(() => true);
    expect(submitQuickCapture('راجع الدرس', { priority: 'high', durationMin: 30 }, 'medium', 1000)).toEqual({ ok: true, dropped: false });
    expect(submitQuickWater(1000)).toBe(true);
    expect(submitQuickDose({ ...dose, earliestSafeDoseAtMs: 500 }, false, 1000)).toBe(true);
    expect(sent.every(isWaveTwoQuickAction)).toBe(true);
    expect(sent[0]).toMatchObject({
      kind: 'capture_task', text: 'راجع الدرس', source: 'overlay', priority: 'high', durationMin: 30, durationMinutes: 30,
    });
    expect(sent[1]).toMatchObject({ kind: 'water_add', cups: 1, source: 'overlay' });
    expect(sent[2]).toMatchObject({
      kind: 'med_confirm', medicationId: 'm1', occurrenceKey: 'med_m1_x', tappedAtMs: 1000, earliestSafeDoseAtMs: 500,
    });
  });

  it('keeps plain capture on add_task and falls back to it when the host rejects chips', () => {
    stubBridge(() => true);
    submitQuickCapture('x', {}, 'medium', 1000);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ kind: 'add_task', title: 'x' });

    stubBridge((kind) => kind === 'add_task');
    expect(submitQuickCapture('x', { durationMin: 15 }, 'medium', 1000)).toEqual({ ok: true, dropped: true });
    expect(sent.map((a) => Reflect.get(a as object, 'kind'))).toEqual(['capture_task', 'add_task']);
    expect(submitQuickWater()).toBe(false);
  });

  it('reads the overlay payload and falls back to the snapshot when it is invalid', () => {
    stubBridge(() => true, {
      getQuickOverlayPayload: () => JSON.stringify({
        waterCount: 3, waterGoal: 10, nextDose: dose, defaultPriority: 'low', updatedAtMs: 1,
        chips: [{ id: 'd', kind: 'duration', label: '45 د', value: '45' }, { id: 'bad' }],
      }),
    });
    const payload = readOverlayPayload();
    expect(resolveQuickHealth(payload, null).water).toEqual({ count: 3, goal: 10 });
    expect(chipChoices(payload).durations).toEqual([{ value: 45, label: '45 د' }]);
    expect(chipChoices(payload).priorities).toHaveLength(3);

    stubBridge(() => true, { getQuickOverlayPayload: () => '{not json' });
    expect(readOverlayPayload()).toBeNull();
    expect(resolveQuickHealth(null, null)).toEqual({ water: null, nextDose: null });
  });
});

describe('quick overlay controls', () => {
  const row = (nextDose: WidgetNextDoseSummary) => renderToStaticMarkup(React.createElement(QuickHealthRow, {
    payload: { waterCount: 2, waterGoal: 8, nextDose, chips: [], defaultPriority: 'medium', updatedAtMs: 1 },
    snapshot: null, onStatus: () => {}, onDone: () => {}, nowMs: 1000,
  }));

  it('renders water and dose with 44px targets and no medication name', () => {
    const html = row(dose);
    expect(html).toContain('<bdi dir="ltr">2/8</bdi>');
    expect(html).toContain('الجرعة التالية');
    expect(html).not.toContain('SecretMed');
    expect(html).toContain('min-h-[44px]');
    expect(html).not.toContain('disabled=""');
    expect(html).not.toMatch(/backdrop-|transition-all/);
  });

  it('blocks confirming before the earliest safe time', () => {
    const html = row({ ...dose, earliestSafeDoseAtMs: 5000 });
    expect(html).toContain('آمنة بعد');
    expect(html).toContain('disabled=""');
  });

  it('renders toggle chips', () => {
    const html = renderToStaticMarkup(React.createElement(QuickCaptureChips, {
      payload: null, value: { priority: 'high' }, onChange: () => {},
    }));
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html.match(/aria-pressed="false"/g)).toHaveLength(5);
  });
});
