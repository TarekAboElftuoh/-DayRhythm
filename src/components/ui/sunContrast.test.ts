import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../../styles/theme-sun-tokens.css', import.meta.url), 'utf8');
const tokens = new Map(Array.from(css.matchAll(/--([\w-]+): ([^;]+);/g), ([, key, value]) => [key, value]));

function rgb(name: string) {
  const hex = tokens.get(name);
  if (!hex || !/^#[\da-f]{6}$/i.test(hex)) throw new Error(`Expected hex for --${name}`);
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
}

function mix(a: number[], weight: number, b: number[]) {
  return a.map((v, i) => v * weight + b[i] * (1 - weight));
}

function luminance(channels: number[]) {
  const [r, g, b] = channels.map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: number[], b: number[]) {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

describe('Sun contrast', () => {
  const whiteSurfaces = [
    'bg-card', 'bg-surface', 'bg-card-elevated', 'bg-locked', 'chrome-bg',
    'dr-kind-bg', 'dr-well', 'dr-modal-surface', 'sun-input-bg',
  ];

  it('locks the Sun canvas, surfaces, accent and primary button ink', () => {
    expect(tokens.get('bg-canvas')).toBe('#EEF1F4');
    for (const surface of [...whiteSurfaces, 'dr-on-accent']) {
      expect(tokens.get(surface), surface).toBe('#FFFFFF');
    }
    for (const accent of ['dr-aqua', 'accent-primary', 'dr-dial-rim']) {
      expect(tokens.get(accent), accent).toBe('#0A7A61');
    }
  });

  it.each(['bg-canvas', ...whiteSurfaces])('keeps text legible on %s', (surface) => {
    for (const ink of ['text-primary', 'text-muted', 'dr-aqua', 'dr-ink-on-wash']) {
      expect(contrast(rgb(ink), rgb(surface))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(['dr-aqua', 'dr-aqua-strong', 'sun-primary-pressed'])('keeps light ink legible on %s', (state) => {
    expect(contrast(rgb('dr-on-accent'), rgb(state))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['success', 'warning', 'danger'])('darkens %s ink on a 15% wash', (tone) => {
    const status = rgb(`dr-${tone}`);
    expect(tokens.get(`dr-${tone}-ink`)).toBe(`color-mix(in srgb, var(--dr-${tone}) 75%, #181A1F)`);
    const ink = mix(status, 0.75, rgb('text-primary'));
    expect(contrast(ink, mix(status, 0.15, rgb('bg-canvas')))).toBeGreaterThanOrEqual(4.5);
  });

  it('distinguishes control boundaries and selected labels', () => {
    const paper = rgb('dr-well');
    expect(tokens.get('dr-hairline')).toBe('rgb(24 26 31 / 12%)');
    expect(tokens.get('dr-control-boundary')).toBe('rgb(24 26 31 / 50%)');
    expect(contrast(mix(rgb('text-primary'), 0.5, paper), paper)).toBeGreaterThanOrEqual(3);
    expect(contrast(rgb('dr-ink-on-wash'), mix(rgb('dr-aqua'), 0.16, paper))).toBeGreaterThanOrEqual(4.5);
    expect(tokens.get('border-active')).toBe('var(--sun-accent-line)');
    expect(tokens.get('sun-accent-line')).toBe('var(--dr-aqua)');
  });
});
