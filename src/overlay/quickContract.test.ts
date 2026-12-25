import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseLaunchAction } from '../app/launchActionRouter';
import { PhoneWidgetsCard } from '../components/mobile/PhoneWidgetsCard';
import { bindQuickHost, canUseQuickVoice, openGeminiInApp, requestQuickVoice } from './quickBridge';
import { QuickOverlayRoot } from './QuickOverlayRoot';
import { resolveQuickVoice } from './useQuickAsk';

const JAVA = path.resolve(import.meta.dirname, '../../native/android-webkit/app/src/main/java/app/dayrhythm/mobile');
const java = (name: string) => fs.readFileSync(path.join(JAVA, `${name}.java`), 'utf8');

afterEach(() => vi.unstubAllGlobals());

describe('Gemini widget: Android host and quick overlay stay in step', () => {
  it('answers every window hook the host calls', () => {
    const win: Record<string, unknown> = {};
    vi.stubGlobal('window', win);
    const onVoice = vi.fn();
    const onMode = vi.fn();
    const unbind = bindQuickHost({ onVoice, onMode });

    const called = new Set([...`${java('QuickOverlayActivity')}${java('QuickOverlayWeb')}`.matchAll(/window\.(__onQuick\w+)\(/g)].map((m) => m[1]));
    expect([...called].sort()).toEqual(['__onQuickMode', '__onQuickVoiceResult']);
    for (const hook of called) expect(typeof win[hook], hook).toBe('function');

    (win.__onQuickVoiceResult as (t: string) => void)('  ما موعد العصر ');
    (win.__onQuickVoiceResult as (t: string) => void)('   ');
    expect(onVoice.mock.calls).toEqual([['ما موعد العصر']]);

    const modes = [...java('GeminiWidgetProvider').matchAll(/overlay\(context, "(\w+)"/g)].map((m) => m[1]);
    expect(modes.sort()).toEqual(['ask', 'today', 'voice']);
    for (const mode of [...modes, 'bogus']) (win.__onQuickMode as (m: string) => void)(mode);
    expect(onMode.mock.calls.flat()).toEqual(modes);

    unbind();
    expect(win).toEqual({});
  });

  it('only calls bridge methods the host exposes', () => {
    const bridge = java('QuickOverlayBridge');
    for (const method of ['getSnapshotJson', 'enqueueAction', 'startVoiceInput', 'openMainApp', 'dismiss', 'triggerHaptic']) {
      expect(bridge).toMatch(new RegExp(`@JavascriptInterface\\s+public \\w+ ${method}\\(`));
    }
    const startVoiceInput = vi.fn();
    const openMainApp = vi.fn();
    vi.stubGlobal('window', { DayRhythmQuick: { startVoiceInput, openMainApp } });
    expect(canUseQuickVoice() && requestQuickVoice() && openGeminiInApp()).toBe(true);
    expect(startVoiceInput).toHaveBeenCalledWith('ar-EG');
    expect(parseLaunchAction(openMainApp.mock.calls[0][0])).toEqual({ kind: 'chat' });
    vi.stubGlobal('window', { DayRhythmQuick: {} });
    expect(canUseQuickVoice() || requestQuickVoice() || openGeminiInApp()).toBe(false);
  });

  it('keeps the markup an older installed app looks for, and shows the mic only with a host', () => {
    const render = (host: object) => {
      vi.stubGlobal('window', { DayRhythmQuick: host });
      vi.stubGlobal('document', { visibilityState: 'visible' });
      return renderToStaticMarkup(React.createElement(QuickOverlayRoot));
    };
    const html = render({ startVoiceInput: () => {} });
    const label = java('QuickOverlayWeb').match(/indexOf\('([^']+)'\)/)?.[1];
    expect(label).toBeTruthy();
    expect(html).toContain('role="dialog"');
    expect(html).toContain('<input');
    expect(html).toContain(label);
    expect(html).toContain('aria-label="إدخال صوتي"');
    expect(render({})).not.toContain('aria-label="إدخال صوتي"');
  });

  it('can pin every home-screen widget from Settings, Gemini included', () => {
    const kinds = [...fs.readFileSync(path.resolve(import.meta.dirname, '../components/mobile/PhoneWidgetsCard.tsx'), 'utf8')
      .matchAll(/kind: '(\w+)'/g)].map((m) => m[1]);
    expect(kinds).toContain('gemini');
    for (const kind of kinds) expect(java('WidgetPinHelper')).toContain(`case "${kind}":`);
    expect(renderToStaticMarkup(React.createElement(PhoneWidgetsCard))).toContain('اسأل Gemini');
  });
});

describe('dictated words in the overlay', () => {
  it('asks from an empty or already asked draft and otherwise keeps what was typed', () => {
    expect(resolveQuickVoice('', '', 'ما القادم', true)).toEqual({ input: 'ما القادم', ask: true });
    expect(resolveQuickVoice('سؤال قديم', 'سؤال قديم', 'ما القادم', true)).toEqual({ input: 'ما القادم', ask: true });
    expect(resolveQuickVoice('شراء', '', 'خبز', true)).toEqual({ input: 'شراء خبز', ask: false });
    expect(resolveQuickVoice('', '', 'ا'.repeat(300), true).input).toHaveLength(200);
  });

  it('keeps a task dictated from quick add out of Gemini', () => {
    expect(resolveQuickVoice('', '', 'شراء خبز', false)).toEqual({ input: 'شراء خبز', ask: false });
  });
});
