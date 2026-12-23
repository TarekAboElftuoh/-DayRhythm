import { describe, expect, it, vi } from 'vitest';
import { routeTierZero } from '../../ai/router/aliasRouter';
import { composerPlaceholder, engineStatus, unavailableText } from './engineCopy';
import { buildNormalizedHistory } from './chatHelpers';
import { LOCAL_ACTION_CHIPS } from './types';

vi.mock('../../services/apiClient', async () => import('../../services/api/chatMessages'));

const local = { mode: 'local', lane: 'chat', online: true, localGate: false } as const;

describe('engine copy', () => {
  it('never offers a pack while the gate is off', () => {
    expect(unavailableText('pack', local)).not.toContain('حزمة');
    expect(unavailableText('pack', { ...local, localGate: true })).toContain('حزمة');
  });

  it('does not blame the network when Local Only is the reason', () => {
    expect(unavailableText('internet', { ...local, lane: 'search' })).toContain('اختار «تلقائي»');
    expect(unavailableText('internet', { ...local, lane: 'search' })).not.toContain('يرجع');
    expect(unavailableText('internet', { ...local, lane: 'maps', online: false })).toContain('يرجع');
  });

  it('shows Local as ready whatever the Gemini link says, and names Gemini only where it may answer', () => {
    const down = { online: true, checking: true, connected: false };
    expect(engineStatus('local', down, false)).toMatchObject({ tone: 'ok' });
    expect(engineStatus('auto', down, false).tone).toBe('busy');
    expect(engineStatus('auto', { ...down, checking: false }, false).tone).toBe('off');
    // Started offline: the probe never ran, so "checking" would spin forever.
    expect(engineStatus('auto', { ...down, online: false }, false)).toMatchObject({ tone: 'off', text: expect.stringContaining('مفيش إنترنت') });
    expect(composerPlaceholder('local', null)).not.toContain('Gemini');
    expect(composerPlaceholder('auto', null)).not.toContain('Gemini');
    expect(composerPlaceholder('cloud', null)).toContain('Gemini');
  });

  it('offers only chips that Tier-0 really runs in Local Only', () => {
    for (const { prompt } of LOCAL_ACTION_CHIPS) {
      expect(routeTierZero(prompt, { nowMs: Date.now(), timeZone: 'Africa/Cairo' }).kind, prompt).toBe('command');
    }
  });

  it('keeps search and maps turns in the history, so a follow-up has context', () => {
    const at = (n: number) => new Date(1_790_000_000_000 + n).toISOString();
    expect(buildNormalizedHistory([
      { id: 'u-1', role: 'user', mode: 'maps', text: 'أقرب صيدلية', createdAtIso: at(1) },
      { id: 'm-1', role: 'model', mode: 'maps', text: 'صيدلية النور', createdAtIso: at(2) },
    ])).toHaveLength(2);
  });
});
