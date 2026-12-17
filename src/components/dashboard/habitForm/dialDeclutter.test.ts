import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { plan, prayers, profile } from '../../../engines/rhythm/magnetFixtures.test-helpers';
import { resolvePrayerWindows } from '../../../engines/prayer/prayerWindows';
import { conflictWalls } from './dialDuration';
import type { DialWallBand } from './dialWalls';
import { HabitDialArtwork } from './HabitDialArtwork';
import { buildDialSectorRuns, buildDialSectors } from './habitDialMath';
import { minArcPath, MIN_ICON_ARC, minToDeg, pt, R_RIM } from './radialDialMath';
import { buildPrayerArcs } from './useHabitMagnets';

const windows = resolvePrayerWindows(prayers, profile, 2);
const arcs = buildPrayerArcs(windows, profile);
const bands: DialWallBand[] = [
  { kind: 'sleep', from: 0, to: 270 },
  { kind: 'nap', from: 810, to: 855 },
  { kind: 'habit', from: 1140, to: 1170 },
];
const sectors = buildDialSectors(buildDialSectorRuns(prayers, plan), prayers, plan, profile, 30);

const renderArtwork = (conflicting = true) =>
  renderToStaticMarkup(
    h(HabitDialArtwork, {
      activeKey: 'after-dhuhr',
      anyFree: false,
      bound: null,
      conflicting,
      dailyRhythmPlan: plan,
      displayDur: 30,
      habitDurationMin: 30,
      habitMagnet: { period: 'dhuhr', edge: 'after' },
      handle: { min: 710, side: 'after' },
      reminderOnly: false,
      sectors,
      snapPulse: 0,
      magnetState: {
        arcs,
        bands,
        sessions: [{ id: 'morning', startMinutes: 420, endMinutes: 480 }],
      },
    } as never),
  );

describe('habit dial de-clutter visual contract', () => {
  it('uses tokens only: no dashed strokes, no hex colours, no r=15 halo, and exactly 2 circles at rest', () => {
    const html = renderArtwork(true);
    expect(html).not.toContain('stroke-dasharray');
    expect(html).not.toContain('r="15"');
    expect(html).not.toContain('backdrop-filter');
    expect(html).not.toContain('transition-all');
    expect(html).not.toContain('active:scale-');
    expect(html).not.toContain('#f59e0b');

    const withoutUrlRefs = html.replace(/url\(#[^)]*\)/g, '');
    expect(withoutUrlRefs).not.toMatch(/#[0-9a-f]{3,8}\b/i);

    const circles = html.match(/<circle[^>]*>/g) ?? [];
    expect(circles).toHaveLength(2);
  });

  it('draws one solid R_RIM rim per prayer starting at adhan and uses var(--dr-warning) for conflicts', () => {
    const html = renderArtwork(true);
    const rimArcs = html.match(new RegExp(`A${R_RIM} ${R_RIM}`, 'g')) ?? [];
    expect(rimArcs).toHaveLength(arcs.length);
    for (const a of arcs) {
      const start = pt(R_RIM, minToDeg(a.adhan));
      expect(html).toContain(`M${start.x} ${start.y}A${R_RIM} ${R_RIM}`);
    }
    expect(html).toContain('stroke="var(--dr-warning)"');
    expect(html).toContain('fill="var(--dr-warning)"');
  });

  it('gives every conflictWalls span a visible hatched wedge path', () => {
    const html = renderArtwork(false);
    const walls = conflictWalls(bands, arcs);
    expect(walls.length).toBeGreaterThan(0);
    for (const w of walls) {
      expect(html).toContain(`d="${minArcPath(w.from, w.to)}"`);
    }
  });

  it('hides icon targets on short sectors (< MIN_ICON_ARC) while keeping thin sector seams', () => {
    const html = renderArtwork(false);
    expect(MIN_ICON_ARC).toBe(90);
    const visibleIcons = sectors.filter((s) => s.primary && s.to - s.from >= MIN_ICON_ARC);
    const shortSectors = sectors.filter((s) => s.primary && s.to - s.from < MIN_ICON_ARC);
    expect(visibleIcons.length).toBeGreaterThan(0);
    expect(shortSectors.length).toBeGreaterThan(0);
    const seams = html.match(/stroke="var\(--dr-hairline\)"/g) ?? [];
    expect(seams).toHaveLength(sectors.length);
  });
});
