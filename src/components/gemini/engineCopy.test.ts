import { describe, expect, it, vi } from 'vitest';
import { composerPlaceholder, engineStatus } from './engineCopy';
import { buildNormalizedHistory } from './chatHelpers';

vi.mock('../../services/apiClient', async () => import('../../services/api/chatMessages'));

describe('engine copy', () => {
  it('reports the Gemini link, and blames the network first', () => {
    const up = { online: true, checking: false, connected: true };
    expect(engineStatus(up)).toMatchObject({ tone: 'ok' });
    expect(engineStatus({ ...up, checking: true }).tone).toBe('busy');
    expect(engineStatus({ ...up, connected: false }).tone).toBe('off');
    // Started offline: the probe never ran, so "checking" would spin forever.
    expect(engineStatus({ online: false, checking: true, connected: false })).toMatchObject({ tone: 'off', text: 'مفيش إنترنت' });
    expect(composerPlaceholder(null)).toContain('Gemini');
  });

  it('keeps search and maps turns in the history, so a follow-up has context', () => {
    const at = (n: number) => new Date(1_790_000_000_000 + n).toISOString();
    expect(buildNormalizedHistory([
      { id: 'u-1', role: 'user', mode: 'maps', text: 'أقرب صيدلية', createdAtIso: at(1) },
      { id: 'm-1', role: 'model', mode: 'maps', text: 'صيدلية النور', createdAtIso: at(2) },
    ])).toHaveLength(2);
  });
});
