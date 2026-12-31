import { describe, expect, it } from 'vitest';
import {
  calculateMasteryScore,
  evaluateTopicMastery,
  INSUFFICIENT_MASTERY_ACTION,
  INSUFFICIENT_MASTERY_LABEL,
  MIN_MASTERY_DISTINCT_QUESTIONS,
} from './mastery';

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

describe('T042.3 evaluateTopicMastery (minimum distinct-question threshold)', () => {
  it('returns insufficient_data with supplementary action below 10 distinct questions (0 and 9)', () => {
    expect(
      evaluateTopicMastery({
        distinctQuestionCount: 0,
        cumulativeAccuracy: null,
        recentAccuracy: null,
      }),
    ).toEqual({
      status: 'insufficient_data',
      masteryScore: null,
      distinctQuestionCount: 0,
      minDistinctQuestions: MIN_MASTERY_DISTINCT_QUESTIONS,
      remainingQuestions: 10,
      label: INSUFFICIENT_MASTERY_LABEL,
      suggestedAction: INSUFFICIENT_MASTERY_ACTION,
    });

    expect(
      evaluateTopicMastery({
        distinctQuestionCount: 9,
        cumulativeAccuracy: 20,
        recentAccuracy: 10,
      }),
    ).toEqual({
      status: 'insufficient_data',
      masteryScore: null,
      distinctQuestionCount: 9,
      minDistinctQuestions: 10,
      remainingQuestions: 1,
      label: INSUFFICIENT_MASTERY_LABEL,
      suggestedAction: INSUFFICIENT_MASTERY_ACTION,
    });
  });

  it('returns sufficient mastery score at and above 10 distinct questions (10 and 20)', () => {
    expect(
      evaluateTopicMastery({
        distinctQuestionCount: 10,
        cumulativeAccuracy: 65,
        recentAccuracy: 80,
      }),
    ).toEqual({
      status: 'sufficient',
      masteryScore: 71,
      distinctQuestionCount: 10,
      minDistinctQuestions: 10,
      remainingQuestions: 0,
    });

    expect(
      evaluateTopicMastery({
        distinctQuestionCount: 20,
        cumulativeAccuracy: 0,
        recentAccuracy: 0,
      }),
    ).toEqual({
      status: 'sufficient',
      masteryScore: 0,
      distinctQuestionCount: 20,
      minDistinctQuestions: 10,
      remainingQuestions: 0,
    });
  });

  it('treats null accuracy as insufficient_data even when count >= threshold', () => {
    expect(
      evaluateTopicMastery({
        distinctQuestionCount: 12,
        cumulativeAccuracy: null,
        recentAccuracy: 80,
      }).status,
    ).toBe('insufficient_data');
    expect(
      evaluateTopicMastery({
        distinctQuestionCount: 12,
        cumulativeAccuracy: 80,
        recentAccuracy: null,
      }).status,
    ).toBe('insufficient_data');
  });

  it('supports custom minDistinctQuestions and rejects invalid counts', () => {
    expect(
      evaluateTopicMastery({
        distinctQuestionCount: 5,
        cumulativeAccuracy: 70,
        recentAccuracy: 80,
        minDistinctQuestions: 5,
      }),
    ).toMatchObject({ status: 'sufficient', masteryScore: 74 });

    expect(() =>
      evaluateTopicMastery({
        distinctQuestionCount: -1,
        cumulativeAccuracy: 50,
        recentAccuracy: 50,
      }),
    ).toThrow(RangeError);
    expect(() =>
      evaluateTopicMastery({
        distinctQuestionCount: 5.5,
        cumulativeAccuracy: 50,
        recentAccuracy: 50,
      }),
    ).toThrow(RangeError);
    expect(() =>
      evaluateTopicMastery({
        distinctQuestionCount: 10,
        cumulativeAccuracy: 50,
        recentAccuracy: 50,
        minDistinctQuestions: 0,
      }),
    ).toThrow(RangeError);
  });
});
