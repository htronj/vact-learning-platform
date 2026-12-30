import { describe, expect, it } from 'vitest';
import { calculateTopicPriority } from './topic-priority';

describe('calculateTopicPriority', () => {
  it('matches the design example where the need to improve is 70', () => {
    expect(
      calculateTopicPriority({ mastery: 30, importance: 90, reviewNeed: 40 }),
    ).toBe(70);
  });

  it('preserves fractional inputs and respects the score bounds', () => {
    expect(
      calculateTopicPriority({ mastery: 30.5, importance: 90, reviewNeed: 40 }),
    ).toBe(69.75);
    expect(
      calculateTopicPriority({ mastery: 100, importance: 0, reviewNeed: 0 }),
    ).toBe(0);
    expect(
      calculateTopicPriority({ mastery: 0, importance: 100, reviewNeed: 100 }),
    ).toBe(100);
  });

  it.each([
    { mastery: -1, importance: 50, reviewNeed: 50 },
    { mastery: 50, importance: 101, reviewNeed: 50 },
    { mastery: 50, importance: 50, reviewNeed: Number.NaN },
  ])('rejects a signal outside the normalized range', (inputs) => {
    expect(() => calculateTopicPriority(inputs)).toThrow(RangeError);
  });
});
