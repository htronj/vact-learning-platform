import { describe, expect, it } from 'vitest';
import {
  RECOMMENDATION_ALGORITHM_VERSION,
  calculatePriorityScore,
  recommend,
  type RecommendationInput,
} from './recommendation';

const sampleInput: RecommendationInput = {
  topics: [
    {
      topicId: 'topic-maintain',
      sortOrder: 3,
      masteryScore: 90,
      importanceScore: 50,
      forgettingScore: 20,
    },
    {
      topicId: 'topic-diagnostic',
      sortOrder: 4,
      masteryScore: null,
      importanceScore: 80,
      forgettingScore: 0,
    },
    {
      topicId: 'topic-priority',
      sortOrder: 2,
      masteryScore: 30,
      importanceScore: 90,
      forgettingScore: 40,
    },
    {
      topicId: 'topic-tie-lower-mastery',
      sortOrder: 5,
      masteryScore: 40,
      importanceScore: 50,
      forgettingScore: 50,
    },
    {
      topicId: 'topic-tie-higher-mastery',
      sortOrder: 1,
      masteryScore: 50,
      importanceScore: 70,
      forgettingScore: 45,
    },
  ],
};

describe('T046 Pure deterministic recommendation module', () => {
  it('returns prioritized topics without mutating caller input (T046.1)', () => {
    const snapshot = JSON.stringify(sampleInput);
    const result = recommend(sampleInput);

    expect(JSON.stringify(sampleInput)).toBe(snapshot);
    expect(result.algorithmVersion).toBe(RECOMMENDATION_ALGORITHM_VERSION);
    expect(result.aiEnabled).toBe(false);
    expect(result.topics.map((t) => t.topicId)).toEqual([
      'topic-priority',
      'topic-tie-lower-mastery',
      'topic-tie-higher-mastery',
      'topic-maintain',
      'topic-diagnostic',
    ]);
    expect(result.topics[0]).toMatchObject({
      rank: 1,
      status: 'ranked',
      weaknessScore: 70,
      priorityScore: 70,
      actionLevel: 'priority',
    });
    expect(result.topics[4]).toMatchObject({
      rank: 5,
      status: 'insufficient_data',
      priorityScore: null,
      actionLevel: null,
    });
  });

  it('produces identical output across 100 repeated runs and shuffled input order (T046.2)', () => {
    const baseline = recommend(sampleInput);

    for (let i = 0; i < 100; i += 1) {
      expect(recommend(sampleInput)).toEqual(baseline);
    }

    const reversed: RecommendationInput = {
      topics: [...sampleInput.topics].reverse(),
    };
    expect(recommend(reversed)).toEqual(baseline);
  });

  it('computes P = 0.5W + 0.3I + 0.2F with W = 100 - M (T047.1)', () => {
    expect(
      calculatePriorityScore({
        masteryScore: 30,
        importanceScore: 90,
        forgettingScore: 40,
      }),
    ).toEqual({
      masteryScore: 30,
      weaknessScore: 70,
      importanceScore: 90,
      forgettingScore: 40,
      priorityScore: 70,
    });

    expect(
      calculatePriorityScore({
        masteryScore: 100,
        importanceScore: 0,
        forgettingScore: 0,
      }).priorityScore,
    ).toBe(0);

    expect(
      calculatePriorityScore({
        masteryScore: 0,
        importanceScore: 100,
        forgettingScore: 100,
      }).priorityScore,
    ).toBe(100);

    expect(
      calculatePriorityScore({
        masteryScore: 66.67,
        importanceScore: 55.5,
        forgettingScore: 33.3,
      }).priorityScore,
    ).toBe(39.98);
  });

  it('rejects out-of-range inputs deterministically', () => {
    for (const bad of [-1, 101, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() =>
        calculatePriorityScore({
          masteryScore: bad,
          importanceScore: 50,
          forgettingScore: 50,
        }),
      ).toThrow(RangeError);
    }
    expect(() =>
      recommend({
        topics: [
          {
            topicId: 'bad',
            sortOrder: 1,
            masteryScore: 101,
            importanceScore: 50,
            forgettingScore: 50,
          },
        ],
      }),
    ).toThrow(RangeError);
  });
});
