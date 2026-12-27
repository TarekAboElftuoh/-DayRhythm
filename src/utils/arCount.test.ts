import { describe, expect, it } from 'vitest';
import { AR_DAY, AR_DOSE, arCount } from './arCount';

describe('arCount', () => {
  it('uses bare singular and dual for 1 and 2', () => {
    expect(arCount(1, AR_DAY)).toBe('يوم');
    expect(arCount(2, AR_DAY)).toBe('يومان');
    expect(arCount(2, AR_DOSE)).toBe('جرعتان');
  });
  it('uses plural for 3-10', () => {
    expect(arCount(3, AR_DOSE)).toBe('3 جرعات');
    expect(arCount(10, AR_DAY)).toBe('10 أيام');
  });
  it('uses singular accusative for 11+', () => {
    expect(arCount(11, AR_DAY)).toBe('11 يومًا');
    expect(arCount(25, AR_DOSE)).toBe('25 جرعة');
  });
  it('treats 0 as plural', () => {
    expect(arCount(0, AR_DAY)).toBe('0 أيام');
  });
  it('cycles plural again at 103-110', () => {
    expect(arCount(103, AR_DAY)).toBe('103 أيام');
    expect(arCount(111, AR_DAY)).toBe('111 يومًا');
  });
});
