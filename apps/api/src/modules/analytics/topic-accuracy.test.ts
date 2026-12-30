import { describe, expect, it } from 'vitest';
import { calculateTopicAccuracy } from './topic-accuracy';

describe('calculateTopicAccuracy', () => {
  it('weights correct and wrong answers and excludes blank answers', () => {
    expect(
      calculateTopicAccuracy([
        { weight: 0.7, outcome: 'correct' },
        { weight: 0.3, outcome: 'wrong' },
        { weight: 0.45, outcome: 'blank' },
      ]),
    ).toBe(70);
  });

  it('preserves the full precision of persisted weights', () => {
    expect(
      calculateTopicAccuracy([
        { weight: 0.0001, outcome: 'correct' },
        { weight: 0.0002, outcome: 'wrong' },
      ]),
    ).toBeCloseTo(100 / 3, 12);
  });

  it('distinguishes zero percent from a zero denominator', () => {
    expect(calculateTopicAccuracy([{ weight: 1, outcome: 'wrong' }])).toBe(0);
    expect(calculateTopicAccuracy([])).toBeNull();
    expect(
      calculateTopicAccuracy([
        { weight: 0, outcome: 'correct' },
        { weight: 0.5, outcome: 'blank' },
      ]),
    ).toBeNull();
  });

  it.each([-0.1, 1.1, 0.00001, Number.NaN, Infinity])(
    'rejects an invalid topic weight %s',
    (weight) => {
      expect(() =>
        calculateTopicAccuracy([{ weight, outcome: 'correct' }]),
      ).toThrow(RangeError);
    },
  );
});
