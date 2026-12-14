import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyThemeSwitch } from '../app/themeSwitch';

const index = readFileSync(new URL('../index.css', import.meta.url), 'utf8');
const shared = readFileSync(new URL('../styles/tokens.css', import.meta.url), 'utf8');
const sun = readFileSync(new URL('../styles/theme-sun-tokens.css', import.meta.url), 'utf8');

// Only root declarations participate in a page theme switch. Dialog overrides stay local.
function rootTokens(css: string, selector: string) {
  const rule = css.split(selector + ' {')[1]?.split('}')[0];
  if (!rule) throw new Error('Missing palette for ' + selector);
  return Array.from(rule.matchAll(/--([\w-]+):\s*([^;]+);/g), ([, key, value]) => [key, value.trim()] satisfies [string, string]);
}

function palette(sunMode: boolean) {
  const tokens = new Map([
    ...rootTokens(index.slice(index.indexOf('@layer base')), ':root'),
    ...rootTokens(shared, ':root'),
    ...(sunMode ? rootTokens(sun, 'html.theme-sun') : []),
  ]);

  function resolve(key: string, seen = new Set<string>()): string {
    const value = tokens.get(key);
    if (!value || seen.has(key)) throw new Error('Missing or cyclic token --' + key);
    const alias = /^var\(--([\w-]+)\)$/.exec(value);
    return alias ? resolve(alias[1], seen.add(key)) : value;
  }
  return resolve;
}

const surfaces = [
  'chrome-bg', 'bg-surface', 'bg-card', 'bg-card-elevated', 'bg-locked', 'dr-kind-bg',
  'dr-bg-surface', 'dr-bg-card', 'dr-bg-card-elevated', 'dr-bg-locked', 'dr-well',
  'dr-floating-surface', 'dr-modal-surface', 'dr-modal-footer-surface',
];

describe('theme switch palettes', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('switches the root palette immediately without motion and restores AMOLED', () => {
    vi.useFakeTimers();
    const classes = new Set<string>();
    const classList = {
      add: (...names: string[]) => names.forEach(name => classes.add(name)),
      remove: (...names: string[]) => names.forEach(name => classes.delete(name)),
      toggle: (name: string, enabled: boolean) => enabled ? classes.add(name) : classes.delete(name),
    };
    vi.stubGlobal('window', { setTimeout, clearTimeout });
    vi.stubGlobal('document', { documentElement: { classList }, querySelector: () => null });
    expect(index).toContain('@import "./styles/theme-sun-tokens.css"');

    for (const nextSun of [true, false]) {
      const commit = vi.fn();
      expect(applyThemeSwitch(nextSun, commit, true)).toBe(false);
      expect([...classes]).toEqual(nextSun ? ['theme-sun'] : []);
      const color = palette(classes.has('theme-sun'));
      const canvas = nextSun ? '#EEF1F4' : '#000000';
      const accent = nextSun ? '#0A7A61' : '#7FFFD4';
      const hairline = nextSun ? 'rgb(24 26 31 / 12%)' : 'rgba(255, 255, 255, 0.12)';
      expect(color('bg-canvas')).toBe(canvas);
      expect(color('dr-bg-canvas')).toBe(canvas);
      for (const key of surfaces) expect(color(key), key).toBe(nextSun ? '#FFFFFF' : '#000000');
      for (const key of ['accent-primary', 'dr-aqua', 'dr-control-rim', 'border-active', 'dr-dial-rim']) {
        expect(color(key), key).toBe(accent);
      }
      for (const key of ['chrome-line', 'dr-kind-border', 'border-subtle', 'border-locked', 'dr-hairline']) {
        expect(color(key), key).toBe(hairline);
      }
      vi.runAllTimers();
      expect(commit).toHaveBeenCalledTimes(1);
    }
  });
});
