import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { MockEl, asEl, stubEngineEnv } from './ambientGlassTestDom';
import { cancelSweep, triggerSweep } from './useSweep';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function start(modal = false) {
  vi.useFakeTimers();
  const host = new MockEl();
  stubEngineEnv(host);
  if (modal) host.setAttribute('data-sweep-scope', 'modal');
  triggerSweep(asEl(host));
  vi.advanceTimersByTime(32);
  return host;
}

it.each([[false, 600], [true, 1200]] as const)('clears a stalled sweep after duration + 120ms (modal %s)', (modal, duration) => {
  const host = start(modal);
  host.setAttribute('disabled', '');
  vi.advanceTimersByTime(duration + 119);
  expect(host.getAttribute('data-sweep')).toBe('run');
  vi.advanceTimersByTime(1);
  expect(host.hasAttribute('data-sweep')).toBe(false);
  expect(host.listeners.get('animationcancel')?.size).toBe(0);
});

it('JS sweep durations match the CSS tokens', () => {
  const css = readFileSync('src/styles/horizon.css', 'utf8');
  const token = (name: string) => Number(css.match(new RegExp(`${name}:\\s*(\\d+)ms`))?.[1]);
  expect([token('--dr-sweep-dur'), token('--dr-sweep-modal-dur')]).toEqual([600, 1200]);
});

it('animationcancel releases both listeners and the timer immediately', () => {
  const host = start();
  const event = Object.assign(new Event('animationcancel'), { animationName: 'dr-sweep-rtl' });
  Object.defineProperty(event, 'target', { value: host });
  for (const handler of host.listeners.get('animationcancel') ?? []) handler(event);
  expect(host.hasAttribute('data-sweep')).toBe(false);
  expect(host.listeners.get('animationend')?.size).toBe(0);
  expect(vi.getTimerCount()).toBe(0);
});

it('restarts independently of the previous fallback and cancels on teardown', () => {
  const host = start();
  vi.advanceTimersByTime(500);
  triggerSweep(asEl(host));
  vi.advanceTimersByTime(250);
  expect(host.getAttribute('data-sweep')).toBe('run');
  cancelSweep(asEl(host));
  expect(vi.getTimerCount()).toBe(0);
  expect(host.hasAttribute('data-sweep')).toBe(false);
});
