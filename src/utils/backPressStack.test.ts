import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { registerBackPress, type BackPriority } from './backPressStack';

const target = new EventTarget();
const closed: string[] = [];
let cleanups: Array<() => void> = [];

/** A surface that closes itself on back, like a component whose `open` flips to false. */
function open(name: string, priority: BackPriority): () => void {
  const remove = registerBackPress(() => { closed.push(name); remove(); }, priority);
  cleanups.push(remove);
  return remove;
}

/** Same shape MainActivity dispatches; true means the web layer consumed it. */
function back(): boolean {
  const e = new Event('dayrhythm:back-press', { cancelable: true });
  target.dispatchEvent(e);
  return e.defaultPrevented;
}

beforeAll(() => vi.stubGlobal('window', target));
afterAll(() => vi.unstubAllGlobals());
afterEach(() => {
  cleanups.forEach((remove) => remove());
  cleanups = [];
  closed.length = 0;
});

describe('back press stack', () => {
  it('closes the nested modal, then the sheet, then the tab, then lets Android take over', () => {
    open('tab', 'tab');
    open('sheet', 'sheet');
    open('modal', 'modal');
    expect([back(), back(), back()]).toEqual([true, true, true]);
    expect(closed).toEqual(['modal', 'sheet', 'tab']);
    expect(back()).toBe(false);
  });

  it('ranks priority above registration order', () => {
    open('modal', 'modal');
    open('sheet', 'sheet');
    open('tab', 'tab');
    back();
    back();
    expect(closed).toEqual(['modal', 'sheet']);
  });

  it('is last in, first out within one priority', () => {
    open('first', 'modal');
    open('second', 'modal');
    back();
    back();
    expect(closed).toEqual(['second', 'first']);
  });

  it('a removed handler is never called, and removing twice is harmless', () => {
    open('kept', 'modal');
    const remove = open('gone', 'modal');
    remove();
    remove();
    back();
    expect(closed).toEqual(['kept']);
  });
});
