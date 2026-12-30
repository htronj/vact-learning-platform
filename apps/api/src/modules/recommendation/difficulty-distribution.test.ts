import { describe, expect, it } from 'vitest';
import { getDifficultyDistribution } from './difficulty-distribution';

describe('getDifficultyDistribution', () => {
  it('selects a diagnostic when mastery is unavailable', () => {
    expect(getDifficultyDistribution(null)).toEqual({ mode: 'diagnostic' });
  });

  it.each([
    [0, 80, 20, 0],
    [39.9, 80, 20, 0],
    [40, 50, 50, 0],
    [59.9, 50, 50, 0],
    [60, 20, 60, 20],
    [79.9, 20, 60, 20],
    [80, 0, 30, 70],
    [100, 0, 30, 70],
  ])(
    'assigns the correct percentages for mastery %d',
    (mastery, easy, medium, hard) => {
      expect(getDifficultyDistribution(mastery)).toEqual({
        mode: 'practice',
        percentages: { easy, medium, hard },
      });
    },
  );

  it.each([-1, 101, Number.POSITIVE_INFINITY, Number.NaN])(
    'rejects an invalid mastery score %s',
    (mastery) => {
      expect(() => getDifficultyDistribution(mastery)).toThrow(RangeError);
    },
  );
});
