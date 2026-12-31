import { describe, expect, it } from 'vitest';
import { calculateMasteryScore } from './mastery';

describe('T042.1 calculateMasteryScore (M = 0.6A + 0.4R)', () => {
  it('computes the Word §40 roadmap example A = 65, R = 80 -> M = 71', () => {
    expect(calculateMasteryScore(65, 80)).toBe(71);
  });

  it('handles exact bounds 0 and 100', () => {
    expect(calculateMasteryScore(0, 0)).toBe(0);
    expect(calculateMasteryScore(100, 100)).toBe(100);
    expect(calculateMasteryScore(100, 0)).toBe(60);
    expect(calculateMasteryScore(0, 100)).toBe(40);
  });

  it('avoids IEEE-754 drift and rounds half-away-from-zero to 2 decimals', () => {
    expect(calculateMasteryScore(66.67, 33.33)).toBe(53.33);
    expect(calculateMasteryScore(0.1, 0.2)).toBe(0.14);
    // 0.6 * 0.01 + 0.4 * 0 = 0.006 -> 0.01
    expect(calculateMasteryScore(0.01, 0)).toBe(0.01);
    // 0.6 * 0 + 0.4 * 0.01 = 0.004 -> 0
    expect(calculateMasteryScore(0, 0.01)).toBe(0);
    // Supports unrounded repeating floats from calculateTopicAccuracy.
    expect(calculateMasteryScore(100 / 3, 100 / 3)).toBe(33.33);
  });

  it.each([
    [-0.01, 50],
    [50, -0.01],
    [100.01, 50],
    [50, 100.01],
    [Number.NaN, 50],
    [50, Number.POSITIVE_INFINITY],
    [Number.NEGATIVE_INFINITY, 50],
  ])('rejects out-of-range or non-finite inputs (%s, %s)', (a, r) => {
    expect(() => calculateMasteryScore(a, r)).toThrow(RangeError);
  });
});
