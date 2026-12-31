import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyRemoteAlertConfirmation } from '../../../app/remoteAlertSignals';
import { addCupToDay, dayCupIds, emptyHydrationDay, toggleCupInDay, waterSlotFromOpId } from '../../../engines/hydration/hydrationDays';
import { mergeRemoteDay } from '../../../engines/hydration/hydrationRemoteDays';
import type { HydrationDayLog } from '../../../types/dayrhythm';

type Captured = { 'aria-label': string; 'data-state'?: string; className?: string; onClick: () => void };
const captured: Captured[] = [];
vi.mock('../../ui/Pressable', () => ({
  Pressable: (props: Captured) => {
    captured.push(props);
    return React.createElement('button', { 'aria-label': props['aria-label'] });
  },
}));

import { HydrationCupGrid } from './HydrationCupGrid';

const TOTAL = 7;
const KEY = '2026-12-15';
const rules = { nowMinutes: 600, lowEnergyActive: false, waterPaused: false };
const plan = Array.from({ length: TOTAL }, (_, i) => ({
  cupIndex: i + 1, timeMinutes: 480 + i * 60, windowAr: '', noteAr: '',
}));

/** Renders the grid and returns the handler list in DOM order. */
function renderGrid(onToggle: (i: number) => void): Captured[] {
  captured.length = 0;
  renderToStaticMarkup(
    React.createElement(HydrationCupGrid, {
      language: 'ar', slots: Array(TOTAL).fill(false), scheduledSlots: plan, onToggleWaterSlot: onToggle, ...rules,
    })
  );
  return [...captured];
}

describe('hydration cup grid: tapped cup N toggles cup N', () => {
  beforeEach(() => { captured.length = 0; });

  it('renders cups in 1..N DOM order and routes each tap to its own index', () => {
    const calls: number[] = [];
    const tiles = renderGrid((i) => calls.push(i));
    expect(tiles).toHaveLength(TOTAL);
    expect(tiles.map((t) => /كوب (\d+)/.exec(t['aria-label'])?.[1])).toEqual(['1', '2', '3', '4', '5', '6', '7']);
    tiles[0].onClick();
    tiles[6].onClick();
    expect(calls).toEqual([0, 6]);
  });

  it('tints a cup whose time has passed with the warning tone, and only that state', () => {
    const tiles = renderGrid(() => {});
    expect(tiles[0]['data-state']).toBe('late');
    expect(tiles[6]['data-state']).not.toBe('late');
    const css = readFileSync(new URL('../../../styles/today-cards.css', import.meta.url), 'utf8');
    expect(css).toMatch(/theme-sun \.dr-cup\[data-state="late"\] \{[^}]*--dr-warning/);
    expect(css.match(/--dr-warning|251 191 36/g)?.length).toBe(css.match(/(?:late|refill)[^}]*\}/g)!.join('').match(/--dr-warning|251 191 36/g)!.length);
  });
});

describe('cross-device sync keeps cup positions (no 1 <-> 7 mirror)', () => {
  const base = (): HydrationDayLog => ({ ...emptyHydrationDay(KEY, 'x', TOTAL), hydrationUpdatedAtMs: 1 });
  const remoteOf = (d: HydrationDayLog) => ({
    cupsLogged: d.cupsLogged, slotOpIds: d.slotOpIds, removedOpIds: d.removedOpIds, updatedAtMs: 9,
  });
  /** Receiver replay of the water_confirmed signal; `slotIndex` omitted like an old/native sender. */
  const receiveSignal = (day: HydrationDayLog, opId: string, slotIndex?: number): HydrationDayLog => {
    let out = day;
    applyRemoteAlertConfirmation({
      action: 'water_confirmed',
      extra: { alertId: 'water', waterOpId: opId, ...(slotIndex !== undefined ? { slotIndex } : {}) },
      fallbackOpId: 'fallback',
      alertId: 'water',
      logWaterCup: (o) => { out = addCupToDay(out, o!.waterOpId!, o!.slotIndex); },
      toggleMedication: () => {},
    });
    return out;
  };
  const only = (d: HydrationDayLog) => d.slots.flatMap((s, i) => (s ? [i + 1] : []));

  it.each([[0, 1], [6, 7]])('PC taps cup %i then mobile shows only cup %i, with or without slotIndex', (idx, cup) => {
    const sender = toggleCupInDay(base(), idx, `w_mk1abc_x9z1_${idx}`);
    for (const withIndex of [true, false]) {
      const viaSignal = receiveSignal(base(), `w_mk1abc_x9z1_${idx}`, withIndex ? idx : undefined);
      expect(only(viaSignal)).toEqual([cup]);
      expect(only(mergeRemoteDay(viaSignal, remoteOf(sender)))).toEqual([cup]);
    }
  });

  it('un-logging cup 1 removes cup 1 and keeps cup 7', () => {
    const both = toggleCupInDay(toggleCupInDay(base(), 6, 'w_a_b_6'), 0, 'w_a_b_0');
    const off = toggleCupInDay(both, 0, 'w_c_d_0');
    expect(only(mergeRemoteDay(both, remoteOf(off)))).toEqual([7]);
  });
});

describe('cup position survives count-only and odd-client paths', () => {
  const day = (): HydrationDayLog => ({ ...emptyHydrationDay(KEY, 'x', TOTAL), hydrationUpdatedAtMs: 1 });

  it('opId index parses even when the client suffix holds "_" or "-"', () => {
    expect(waterSlotFromOpId('w_mk1abc_a_b9_6')).toBe(6);
    expect(waterSlotFromOpId('w_mk1abc_x-9z_0')).toBe(0);
    expect(waterSlotFromOpId('w_occ_water_1_2026-12-15_1')).toBeUndefined();
    expect(waterSlotFromOpId('w_nat_1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed')).toBeUndefined();
  });

  it('cup 7 stays cup 7 when the cloud settings payload is built from a day without stored ids', () => {
    const legacy: HydrationDayLog = { ...day(), slots: [false, false, false, false, false, false, true], cupsLogged: 1 };
    const ids = dayCupIds(legacy);
    expect(ids.map(Boolean)).toEqual(legacy.slots);
    const received = mergeRemoteDay(day(), { cupsLogged: 1, slotOpIds: ids, updatedAtMs: 9 });
    expect(received.slots.flatMap((s, i) => (s ? [i + 1] : []))).toEqual([7]);
  });
});
