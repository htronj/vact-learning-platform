import {
  evaluateTopicMastery,
  interpretMasteryScore,
} from '@vact/shared/mastery';
import { describe, expect, it } from 'vitest';
import { calculateRecentAccuracy } from './recent-accuracy';
import { calculateTopicAccuracy } from './topic-accuracy';

describe('T042.6 end-to-end mastery evaluation (sufficient vs insufficient data)', () => {
  it('treats 9 distinct questions repeated across 15 attempts as insufficient_data (never 0)', () => {
    // 9 distinct questions, Q1 repeated 7 times (15 total answered rows, only 9 distinct).
    const records = [
      ...Array.from({ length: 7 }, (_, i) => ({
        questionId: 'q-1',
        answeredAt: new Date(Date.UTC(2026, 11, 1, 8, i)).toISOString(),
        outcome: 'correct' as const,
      })),
      ...Array.from({ length: 8 }, (_, i) => ({
        questionId: `q-${i + 2}`,
        answeredAt: new Date(Date.UTC(2026, 11, 2, 8, i)).toISOString(),
        outcome: 'wrong' as const,
      })),
    ];

    const recent = calculateRecentAccuracy(records);
    const cumulative = calculateTopicAccuracy(
      records.map((r) => ({ weight: 1, outcome: r.outcome })),
    );
    expect(recent.distinctQuestionCount).toBe(9);

    const evaluated = evaluateTopicMastery({
      distinctQuestionCount: recent.distinctQuestionCount,
      cumulativeAccuracy: cumulative,
      recentAccuracy: recent.accuracy,
    });
    expect(evaluated.status).toBe('insufficient_data');
    expect(evaluated.masteryScore).toBeNull();
    expect(interpretMasteryScore(evaluated.masteryScore)).toMatchObject({
      band: 'insufficient_data',
      label: 'Chưa đủ dữ liệu',
    });
  });

  it('produces exact mastery score and band once distinct answered count reaches 10 (A=65, R=80 -> M=71)', () => {
    // Separate synthetic histories matching the Word §40 example inputs (A = 65%, R = 80% -> M = 71).
    const recentRecords = Array.from({ length: 20 }, (_, i) => ({
      questionId: `q-${i + 1}`,
      answeredAt: new Date(Date.UTC(2026, 11, 10, 9, i)).toISOString(),
      outcome: i < 4 ? ('wrong' as const) : ('correct' as const),
    }));
    const recent = calculateRecentAccuracy(recentRecords);
    expect(recent.distinctQuestionCount).toBe(20);
    expect(recent.accuracy).toBe(80);

    const cumulative = calculateTopicAccuracy([
      ...Array.from({ length: 13 }, () => ({
        weight: 1,
        outcome: 'correct' as const,
      })),
      ...Array.from({ length: 7 }, () => ({
        weight: 1,
        outcome: 'wrong' as const,
      })),
    ]);
    expect(cumulative).toBe(65);

    const evaluated = evaluateTopicMastery({
      distinctQuestionCount: recent.distinctQuestionCount,
      cumulativeAccuracy: cumulative,
      recentAccuracy: recent.accuracy,
    });
    expect(evaluated).toEqual({
      status: 'sufficient',
      masteryScore: 71,
      distinctQuestionCount: 20,
      minDistinctQuestions: 10,
      remainingQuestions: 0,
    });
    expect(interpretMasteryScore(evaluated.masteryScore)).toEqual({
      band: 'proficient',
      rangeLabel: '60–79',
      label: 'Khá, cần củng cố',
      suggestedAction: null,
    });
  });

  it('interprets decimal boundaries without gaps (39.99, 40, 59.99, 60, 79.99, 80)', () => {
    expect(interpretMasteryScore(39.99).band).toBe('foundation');
    expect(interpretMasteryScore(40).band).toBe('review');
    expect(interpretMasteryScore(59.99).band).toBe('review');
    expect(interpretMasteryScore(60).band).toBe('proficient');
    expect(interpretMasteryScore(79.99).band).toBe('proficient');
    expect(interpretMasteryScore(80).band).toBe('mastered');
    expect(() => interpretMasteryScore(-1)).toThrow(RangeError);
    expect(() => interpretMasteryScore(101)).toThrow(RangeError);
  });
});
