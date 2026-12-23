import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { canStartHorizontalGesture, SCREEN_EDGE_GUARD_PX } from './edgeGuard';
import { computeToastPlacement } from '../components/ui/Toast';
import { DayModesSection } from '../components/lifeProfile/DayModesSection';
import { ActiveTimeBlockCard } from '../components/timeline/TimeBlockActiveCard';
import type { DayTimelinePlacedItem } from '../engines/lifeRhythmEngine';

describe('Polish B edge guard, targets, bidi, and toast placement', () => {
  it('enforces a true >= 28px screen-edge swipe guard on both edges', () => {
    expect(SCREEN_EDGE_GUARD_PX).toBe(28);
    const ev = (clientX: number) => ({ isPrimary: true, button: 0, clientX });
    expect(canStartHorizontalGesture(ev(26.25), 421)).toBe(false);
    expect(canStartHorizontalGesture(ev(27.9), 421)).toBe(false);
    expect(canStartHorizontalGesture(ev(28), 421)).toBe(true);
    expect(canStartHorizontalGesture(ev(421 - 28), 421)).toBe(true);
    expect(canStartHorizontalGesture(ev(421 - 27.9), 421)).toBe(false);
    expect(canStartHorizontalGesture({ isPrimary: false, button: 0, clientX: 200 }, 421)).toBe(false);
  });

  it('uses explicit min-h-[44px]! on DayModesSection buttons', () => {
    const html = renderToStaticMarkup(createElement(DayModesSection, {
      language: 'ar',
      onToggleLanguage: vi.fn(),
      lowEnergyActive: false,
      onToggleLowEnergyToday: vi.fn(),
      travelActive: false,
      onOpenTravel: vi.fn(),
    }));
    expect(html).not.toContain('min-h-11!');
    expect(html.match(/min-h-\[44px\]!/g)).toHaveLength(3);
  });

  it('puts dir="auto" and truncate on the same <bdi> element for English grid titles', () => {
    const item = {
      id: 'ev-1',
      kind: 'event',
      title: 'Quarterly OKR review #48213',
      startMin: 540,
      endMin: 600,
      durationMin: 60,
      completed: false,
      emoji: '📅',
    } as unknown as DayTimelinePlacedItem;
    const html = renderToStaticMarkup(createElement(ActiveTimeBlockCard, {
      item, topPx: 0, heightPx: 60, language: 'ar', isNow: false,
    }));
    expect(html).toMatch(/<bdi[^>]*dir="auto"[^>]*class="[^"]*truncate[^"]*"[^>]*>Quarterly OKR review #48213<\/bdi>/);
  });

  it('docks toasts at top when a modal sheet (e.g. MedDoseSheet) is open, and lifts above Assistant composer', () => {
    const modalDoc = {
      querySelector: (sel: string) => (sel.includes('aria-modal') ? {} : null),
    } as unknown as Document;
    expect(computeToastPlacement(modalDoc, { innerHeight: 926, innerWidth: 421 })).toEqual({
      dockTop: true,
      bottomOffsetPx: 0,
    });

    const composerForm = {
      getBoundingClientRect: () => ({ top: 770, height: 68 }),
    };
    const chatDoc = {
      querySelector: (sel: string) => {
        if (sel.includes('data-gemini-active')) return { querySelector: () => composerForm };
        return null;
      },
      getElementById: () => ({ inert: true, offsetHeight: 0 }),
    } as unknown as Document;
    vi.stubGlobal('document', chatDoc);
    const placed = computeToastPlacement(chatDoc, { innerHeight: 926, innerWidth: 421 });
    expect(placed.dockTop).toBe(false);
    // 926 - 770 + 8 - 76 = 88px lift above composer
    expect(placed.bottomOffsetPx).toBe(88);
    vi.unstubAllGlobals();
  });
});
