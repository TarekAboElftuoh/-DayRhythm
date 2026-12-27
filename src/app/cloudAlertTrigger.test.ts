import { describe, it, expect, vi } from 'vitest';

vi.mock('../engines/audioEngine', () => ({ DEFAULT_SOUND_REPEATS: {} }));

import { buildCloudAlertTrigger } from './cloudAlertTrigger';
import { hasFiredInSession, markFiredInSession } from './alarmOccurrenceGuard';

describe('buildCloudAlertTrigger', () => {
  it('water cloud trigger: 💧 badge, clean title, water source label, occurrenceKey', () => {
    const t = buildCloudAlertTrigger({ title: '💧 وقت شرب الماء', kind: 'water', occurrenceKey: 'water:1' });
    expect(t.badge).toBe('💧');
    expect(t.kind).toBe('water');
    expect(t.options.privacyEmoji).toBe('💧');
    expect(t.options.displayTitle).toBe('وقت شرب الماء');
    expect(t.options.sourceLabel).toBe('ترطيب يومي');
    expect(t.options.occurrenceKey).toBe('water:1');
  });

  it('keeps explicit privacyEmoji/sourceLabel and strips duplicated leading emoji', () => {
    const t = buildCloudAlertTrigger({ title: '💊 دواء', privacyEmoji: '💊', sourceLabel: 'موعد', kind: 'medication' });
    expect(t.badge).toBe('💊');
    expect(t.options.displayTitle).toBe('دواء');
    expect(t.options.sourceLabel).toBe('موعد');
  });

  it('dedupes against an occurrence already fired locally', () => {
    const t = buildCloudAlertTrigger({ title: '💧 ماء', kind: 'water', occurrenceKey: 'water:dedupe-1' });
    const key = t.options.occurrenceKey as string;
    const mem = new Map<string, string>();
    const store = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    };
    vi.stubGlobal('window', { sessionStorage: store, localStorage: store });
    expect(hasFiredInSession(key)).toBe(false);
    markFiredInSession(key);
    expect(hasFiredInSession(key)).toBe(true);
  });
});
