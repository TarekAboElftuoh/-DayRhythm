import { describe, expect, it, vi } from 'vitest';
import { runAssistantTierZero } from './runAssistantTierZero';
import { routeProviderTurn } from '../../ai/providerRouter';
import { sanitizePersistedChats } from '../../services/api/chatMessages';

vi.mock('../../firebase/core', () => ({ db: {} }));
vi.mock('../../firebase/memoriesRepo', () => ({ sanitizeMemoryItem: (item: unknown) => item }));

describe('offline Assistant entry point', () => {
  it('logs one cup in airplane mode with no cloud call and preserves the provider after reload', async () => {
    const logCup = vi.fn(() => true);
    const cloud = vi.fn();
    const result = await routeProviderTurn({
      mode: 'cloud', lane: 'chat', online: false, context: {}, signal: new AbortController().signal,
      tierZero: () => runAssistantTierZero('شربت كوباية', 'm-1', 'Africa/Cairo', undefined, logCup),
      cloud, allowLocalAnswer: false,
    });
    expect(result).toEqual({ provider: 'tier0', value: { text: 'سجّلت كوباية مية.' } });
    expect(logCup).toHaveBeenCalledTimes(1);
    expect(cloud).not.toHaveBeenCalled();
    const welcome = { id: 'welcome-1', role: 'model', mode: 'chat', text: 'hello' } as const;
    expect(sanitizePersistedChats([{ ...welcome, id: 'm-1', provider: 'tier0' }], welcome)[0].provider).toBe('tier0');
  });
});
