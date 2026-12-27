import { describe, expect, it } from 'vitest';
import type { DynamicHabit } from '../types/dayrhythm';
import { isCupLate, isWaterPaused, resolveNextCup, type CupRules } from './dashboard/hydration/cupState';
import { KIND_MARKS } from './timeline/kindMark';
import { busySpans } from './tasks/taskScrub';
import { clampSnap, parseTyped, stepBy } from './ui/scrub/scrubMath';
import { clampNumericProfileField } from './lifeProfile/types';
import { habitFace } from '../engines/rhythm/timelineMagnets';

const slot = (cupIndex: number, timeMinutes: number, silent = false) => ({ cupIndex, timeMinutes, windowAr: '', noteAr: '', silent });
const cups = [slot(1, 480), slot(2, 600), slot(3, 720, true), slot(4, 840)];
const none = ['', '', '', ''] as unknown as Parameters<typeof isCupLate>[1];
const rules = (nowMinutes: number, over: Partial<CupRules> = {}): CupRules => ({ nowMinutes, lowEnergyActive: false, waterPaused: false, ...over });
const lateCups = (r: CupRules, logged = none) => cups.map((_, i) => isCupLate(cups, logged, i, r));

describe('late water cups', () => {
  it('is late from 10 minutes past, and only while unlogged', () => {
    expect(isCupLate(cups, none, 0, rules(489))).toBe(false);
    expect(isCupLate(cups, none, 0, rules(490))).toBe(true);
    const logged = [true, '', '', ''] as unknown as typeof none;
    expect(isCupLate(cups, logged, 0, rules(900))).toBe(false);
  });

  it('skips silent, calm-day and travel-paused cups', () => {
    expect(lateCups(rules(900))).toEqual([true, true, false, true]);
    expect(lateCups(rules(900, { lowEnergyActive: true }))).toEqual([true, false, false, false]);
    expect(lateCups(rules(900, { waterPaused: true }))).toEqual([false, false, false, false]);
    expect(isWaterPaused({ active: true, deferredCategories: ['water'] } as never)).toBe(true);
    expect(isWaterPaused({ active: false, deferredCategories: ['water'] } as never)).toBe(false);
  });

  it('never offers a past cup as the next one', () => {
    expect(resolveNextCup(cups, none, 481)).toEqual({ kind: 'next', slot: cups[1] });
    expect(resolveNextCup(cups, none, 841)).toEqual({ kind: 'remaining', count: 4 });
    expect(resolveNextCup(cups, [true, true, true, true] as unknown as typeof none, 841)).toEqual({ kind: 'done' });
  });
});

describe('habit vs task vs event', () => {
  it('gives each kind its own bar shape and icon', () => {
    const marks = [KIND_MARKS.event, KIND_MARKS.habit, KIND_MARKS.task];
    expect(marks.map((m) => m.labelAr)).toEqual(['موعد', 'عادة', 'مهمة']);
    expect(new Set(marks.map((m) => m.Icon)).size).toBe(3);
    expect(KIND_MARKS.event.barClass).toBe('bg-[var(--dr-aqua)]');
    expect(KIND_MARKS.habit.barStyle?.backgroundImage).toContain('repeating-linear-gradient');
    expect(KIND_MARKS.task.barClass).toBe('border border-[var(--dr-aqua)]');
  });

  it("shows the habit's own emoji, once", () => {
    const habit = (title: string) => ({ title }) as DynamicHabit;
    expect(habitFace(habit('🧘 تأمل'), '🌅')).toEqual({ emoji: '🧘', title: 'تأمل' });
    expect(habitFace(habit('قراءة'), '🌅')).toEqual({ emoji: '🌅', title: 'قراءة' });
  });
});

describe('task bar busy time', () => {
  const item = (id: string, kind: string, completed = false) => ({ id, kind, startMin: 600, endMin: 600, completed });

  it('keeps events and open tasks, never habits, with a visible minimum width', () => {
    const spans = busySpans([item('e', 'event'), item('t', 'task'), item('d', 'task', true), item('h', 'habit')]);
    expect(spans).toEqual([{ id: 'e', startMin: 600, endMin: 605 }, { id: 't', startMin: 600, endMin: 605 }]);
  });
});

describe('0.1 kg weight steps', () => {
  const clean = /^\d+(\.\d)?$/;

  it('gives a clean one-decimal value for every step from 30 to 250', () => {
    for (let i = 0; i <= 2200; i++) {
      const value = clampSnap(30 + i * 0.1, 30, 250, 0.1);
      expect(value).toBe((300 + i) / 10);
      expect(String(value)).toMatch(clean);
    }
  });

  it('does not drift when a held button chains steps both ways', () => {
    let value = 30;
    for (let i = 1; i <= 2200; i++) {
      value = stepBy(value, 1, 30, 250, 0.1);
      expect(value).toBe((300 + i) / 10);
    }
    for (let i = 2199; i >= 0; i--) {
      value = stepBy(value, -1, 30, 250, 0.1);
      expect(value).toBe((300 + i) / 10);
    }
  });

  it('accepts typed values inside one 30–250 range', () => {
    expect(parseTyped('٧٠٫٣', 30, 250, 0.1)).toBe(70.3);
    expect(clampNumericProfileField('weightKg', 20)).toBe(30);
    expect(clampNumericProfileField('weightKg', 300)).toBe(250);
    expect(clampNumericProfileField('weightKg', 70.3)).toBe(70.3);
  });
});
