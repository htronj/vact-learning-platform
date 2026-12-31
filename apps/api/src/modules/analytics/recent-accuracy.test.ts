import { describe, expect, it } from 'vitest';
import {
  calculateRecentAccuracy,
  DEFAULT_RECENT_WINDOW_SIZE,
} from './recent-accuracy';

describe('T042.2 calculateRecentAccuracy (R over distinct recent questions)', () => {
  it('counts repeating the same question 5 times as exactly 1 distinct question using its latest answered outcome', () => {
    const repeats = [
      {
        questionId: 'q-1',
        answeredAt: '2026-12-01T08:00:00Z',
        outcome: 'wrong' as const,
      },
      {
        questionId: 'q-1',
        answeredAt: '2026-12-02T08:00:00Z',
        outcome: 'wrong' as const,
      },
      {
        questionId: 'q-1',
        answeredAt: '2026-12-03T08:00:00Z',
        outcome: 'correct' as const,
      },
      {
        questionId: 'q-1',
        answeredAt: '2026-12-04T08:00:00Z',
        outcome: 'wrong' as const,
      },
      {
        questionId: 'q-1',
        answeredAt: '2026-12-05T08:00:00Z',
        outcome: 'correct' as const,
      },
    ];

    expect(calculateRecentAccuracy(repeats)).toEqual({
      windowSize: DEFAULT_RECENT_WINDOW_SIZE,
      distinctQuestionCount: 1,
      correctCount: 1,
      wrongCount: 0,
      accuracy: 100,
    });
  });

  it('keeps only the latest 20 distinct answered questions (dropping older ones)', () => {
    const records = Array.from({ length: 25 }, (_, i) => ({
      questionId: `q-${i + 1}`,
      answeredAt: new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString(),
      // Oldest 5 (q-1..q-5) are wrong; newest 20 (q-6..q-25) are 15 correct, 5 wrong.
      outcome:
        i < 5
          ? ('wrong' as const)
          : i < 10
            ? ('wrong' as const)
            : ('correct' as const),
    }));

    expect(calculateRecentAccuracy(records)).toEqual({
      windowSize: 20,
      distinctQuestionCount: 20,
      correctCount: 15,
      wrongCount: 5,
      accuracy: 75,
    });
  });

  it('excludes blank attempts so blanks never count as wrong or overwrite an answered attempt', () => {
    const result = calculateRecentAccuracy([
      {
        questionId: 'q-1',
        answeredAt: '2026-12-01T08:00:00Z',
        outcome: 'correct',
      },
      {
        questionId: 'q-1',
        answeredAt: '2026-12-02T08:00:00Z',
        outcome: 'blank',
      },
      {
        questionId: 'q-2',
        answeredAt: '2026-12-03T08:00:00Z',
        outcome: 'blank',
      },
    ]);

    expect(result).toEqual({
      windowSize: 20,
      distinctQuestionCount: 1,
      correctCount: 1,
      wrongCount: 0,
      accuracy: 100,
    });
  });

  it('returns null accuracy when no distinct answered questions exist', () => {
    expect(calculateRecentAccuracy([])).toEqual({
      windowSize: 20,
      distinctQuestionCount: 0,
      correctCount: 0,
      wrongCount: 0,
      accuracy: null,
    });
  });

  it('supports weighted distinct questions and rejects invalid inputs', () => {
    const weighted = calculateRecentAccuracy([
      {
        questionId: 'q-1',
        answeredAt: '2026-12-01T08:00:00Z',
        outcome: 'correct',
        weight: 0.7,
      },
      {
        questionId: 'q-2',
        answeredAt: '2026-12-02T08:00:00Z',
        outcome: 'wrong',
        weight: 0.3,
      },
    ]);
    expect(weighted.accuracy).toBe(70);

    expect(() => calculateRecentAccuracy([], 0)).toThrow(RangeError);
    expect(() => calculateRecentAccuracy([], -5)).toThrow(RangeError);
    expect(() =>
      calculateRecentAccuracy([
        {
          questionId: '',
          answeredAt: '2026-12-01T00:00:00Z',
          outcome: 'correct',
        },
      ]),
    ).toThrow(RangeError);
    expect(() =>
      calculateRecentAccuracy([
        { questionId: 'q-1', answeredAt: 'not-a-date', outcome: 'correct' },
      ]),
    ).toThrow(RangeError);
  });
});
