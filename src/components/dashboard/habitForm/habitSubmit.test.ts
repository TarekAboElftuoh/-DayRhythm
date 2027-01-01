import { createElement } from 'react';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { plan, prayers } from '../../../engines/rhythm/magnetFixtures.test-helpers';
import { HabitFormFooter } from './HabitFormFooter';
import { biweeklyWeekStartOf, claimSubmit, habitSaveTitle, hasHabitName, rangedDurationMin, suggestionFields } from './habitSubmit';

describe('habitSaveTitle', () => {
  it('keeps an emoji the user typed in place of the saved one, without adding a second', () => {
    expect(habitSaveTitle('🎯 قراءة', '📚 قراءة', '📖')).toBe('🎯 قراءة');
  });
  it('replaces the saved emoji when only the name changed', () => {
    expect(habitSaveTitle('📚 كتابة', '📚 قراءة', '📝')).toBe('📝 كتابة');
  });
  it('leaves an untouched title and a self-chosen new one as they are', () => {
    expect(habitSaveTitle(' 📚 قراءة ', '📚 قراءة', '')).toBe('📚 قراءة');
    expect(habitSaveTitle('☕ قهوة', undefined, '')).toBe('☕ قهوة');
    expect(habitSaveTitle('قهوة', undefined, '☕')).toBe('☕ قهوة');
  });
});

describe('hasHabitName', () => {
  it('needs words, not only an emoji or spaces', () => {
    expect(hasHabitName('📚')).toBe(false);
    expect(hasHabitName('   ')).toBe(false);
    expect(hasHabitName('📚 قراءة')).toBe(true);
  });
});

describe('biweeklyWeekStartOf', () => {
  const habit = { id: 'h', title: 't', status: 'active', anchor: 'duha', durationMin: 15, completedDates: [], cadence: 'biweekly' } as const;
  it('keeps an older biweekly habit on its Sunday weeks, and starts new ones on Saturday', () => {
    expect(biweeklyWeekStartOf(habit as never)).toBe(0);
    expect(biweeklyWeekStartOf({ ...habit, biweeklyWeekStart: 6 } as never)).toBe(6);
    expect(biweeklyWeekStartOf({ ...habit, cadence: 'weekly' } as never)).toBe(6);
    expect(biweeklyWeekStartOf(undefined)).toBe(6);
  });
  it('is sent by the form', () => {
    expect(readFileSync('src/components/dashboard/HabitFormModal.tsx', 'utf8')).toContain('biweeklyWeekStart: biweeklyWeekStartOf(saved)');
  });
});

describe('claimSubmit', () => {
  it('lets one save through while the sheet is still animating out', () => {
    const open = { current: true };
    expect(claimSubmit(open)).toBe(true);
    expect(claimSubmit(open)).toBe(false);
  });
});

describe('suggestionFields', () => {
  it('gives a suggested fixed time an anchor that is not "any time"', () => {
    const fields = suggestionFields({ fixedTime24: '15:00' }, prayers, plan);
    expect(fields?.fixedTime24).toBe('15:00');
    expect(fields?.magnet).toBeNull();
    expect(fields?.anchor).not.toBe('any-free-slot');
  });
  it('clears the fixed time for a suggested link', () => {
    expect(suggestionFields({ magnet: { period: 'dhuhr', edge: 'after' } }, prayers, plan))
      .toMatchObject({ magnet: { period: 'dhuhr', edge: 'after' }, fixedTime24: '' });
    expect(suggestionFields({}, prayers, plan)).toBeNull();
  });
});

describe('rangedDurationMin', () => {
  const slot = { startMin: 700, endMin: 790, blocked: null };
  it('is the gap for a range habit, so the stepper shows it and cannot edit a hidden number', () => {
    expect(rangedDurationMin({ period: 'dhuhr', edge: 'after', untilPeriod: 'asr' }, slot)).toBe(90);
  });
  it('is nothing for a plain link or a blocked range', () => {
    expect(rangedDurationMin({ period: 'dhuhr', edge: 'after' }, slot)).toBeNull();
    expect(rangedDurationMin(null, slot)).toBeNull();
    expect(rangedDurationMin({ period: 'dhuhr', edge: 'after', untilPeriod: 'asr' }, { ...slot, blocked: {} })).toBeNull();
  });
});

describe('HabitFormFooter', () => {
  const html = (canSave: boolean, canDefer: boolean) => renderToStaticMarkup(createElement(HabitFormFooter, {
    isEditing: false, canSave, canDefer, onSaveTap: () => {}, onSaveDeferred: () => {},
  }));
  const disabled = (markup: string) => (markup.match(/ disabled=""/g) ?? []).length;
  it('still saves as deferred when the chosen time is blocked', () => {
    expect(disabled(html(false, true))).toBe(1);
    expect(disabled(html(false, false))).toBe(2);
    expect(disabled(html(true, true))).toBe(0);
  });
});
