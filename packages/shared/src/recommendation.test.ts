import { describe, expect, it } from 'vitest';
import {
  FORGETTING_SCORE_TABLE,
  RECOMMENDATION_ACTION_LABELS,
  RECOMMENDATION_ALGORITHM_VERSION,
  calculateForgettingScore,
  calculatePriorityScore,
  classifyActionLevel,
  daysBetweenUtcDates,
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

  it('maps elapsed days to forgetting score F monotonically (T047.3)', () => {
    expect(FORGETTING_SCORE_TABLE).toEqual([
      { days: 0, score: 0 },
      { days: 1, score: 10 },
      { days: 3, score: 30 },
      { days: 7, score: 60 },
      { days: 14, score: 85 },
      { days: 21, score: 100 },
    ]);

    expect(calculateForgettingScore(null)).toBe(100);
    expect(calculateForgettingScore(0)).toBe(0);
    expect(calculateForgettingScore(1)).toBe(10);
    expect(calculateForgettingScore(2)).toBe(20);
    expect(calculateForgettingScore(3)).toBe(30);
    expect(calculateForgettingScore(7)).toBe(60);
    expect(calculateForgettingScore(14)).toBe(85);
    expect(calculateForgettingScore(21)).toBe(100);
    expect(calculateForgettingScore(30)).toBe(100);

    // Adjacent-day monotonicity across the entire curve.
    for (let day = 0; day < 21; day += 1) {
      expect(calculateForgettingScore(day + 1)).toBeGreaterThan(
        calculateForgettingScore(day),
      );
    }

    expect(daysBetweenUtcDates(null, '2026-12-31T08:00:00.000Z')).toBeNull();
    expect(
      daysBetweenUtcDates(
        '2027-01-01T00:00:00.000Z',
        '2026-12-31T08:00:00.000Z',
      ),
    ).toBe(0);
    expect(
      daysBetweenUtcDates(
        '2026-12-24T08:00:00.000Z',
        '2026-12-31T08:00:00.000Z',
      ),
    ).toBe(7);

    expect(() => calculateForgettingScore(-1)).toThrow(RangeError);
    expect(() => calculateForgettingScore(Number.NaN)).toThrow(RangeError);
  });

  it('classifies action levels strictly at boundaries 44, 45, 69, 70 (T047.4)', () => {
    expect(classifyActionLevel(0)).toBe('maintain');
    expect(classifyActionLevel(44)).toBe('maintain');
    expect(classifyActionLevel(44.99)).toBe('maintain');
    expect(classifyActionLevel(45)).toBe('normal');
    expect(classifyActionLevel(69)).toBe('normal');
    expect(classifyActionLevel(69.99)).toBe('normal');
    expect(classifyActionLevel(70)).toBe('priority');
    expect(classifyActionLevel(100)).toBe('priority');
    expect(RECOMMENDATION_ACTION_LABELS).toEqual({
      priority: 'Ưu tiên đưa vào lộ trình',
      normal: 'Ôn tập thông thường',
      maintain: 'Duy trì định kỳ',
    });
    expect(() => classifyActionLevel(-0.1)).toThrow(RangeError);
    expect(() => classifyActionLevel(100.1)).toThrow(RangeError);
  });

  it('breaks equal priority ties by masteryScore asc, sortOrder asc, then topicId asc (T047.5)', () => {
    const tiedTopics = [
      {
        topicId: 'topic-b',
        sortOrder: 2,
        masteryScore: 40,
        importanceScore: 50,
        forgettingScore: 50,
      },
      {
        topicId: 'topic-a',
        sortOrder: 2,
        masteryScore: 40,
        importanceScore: 50,
        forgettingScore: 50,
      },
      {
        topicId: 'topic-early-order',
        sortOrder: 1,
        masteryScore: 40,
        importanceScore: 50,
        forgettingScore: 50,
      },
      {
        topicId: 'topic-higher-mastery',
        sortOrder: 0,
        masteryScore: 50,
        importanceScore: 70,
        forgettingScore: 45,
      },
    ];
    const expectedOrder = [
      'topic-early-order',
      'topic-a',
      'topic-b',
      'topic-higher-mastery',
    ];

    const permutations = [
      tiedTopics,
      [...tiedTopics].reverse(),
      [tiedTopics[2], tiedTopics[3], tiedTopics[0], tiedTopics[1]],
    ];
    for (const perm of permutations) {
      const result = recommend({ topics: perm });
      expect(result.topics.every((t) => t.priorityScore === 55)).toBe(true);
      expect(result.topics.map((t) => t.topicId)).toEqual(expectedOrder);
    }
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
