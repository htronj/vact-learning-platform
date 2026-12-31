import { describe, expect, it } from 'vitest';
import { calculateTopicAccuracy } from './topic-accuracy';

const round2 = (value: number | null) =>
  value === null ? null : Math.round(value * 100) / 100;

/**
 * T041.3 hand-calculated reconciliation for questions split 0.7 / 0.3 across
 * two topics (Topic A and Topic B), matching `supabase/tests/topic_weight_reconciliation.test.sql`.
 */
describe('T041.3 manual 0.7 / 0.3 multi-topic weight reconciliation', () => {
  it('matches hand-calculated per-attempt and cumulative totals across two attempts', () => {
    // Attempt 1: Q1 correct, Q2 wrong, Q3 blank (each split 0.7 A / 0.3 B)
    const attempt1A = [
      { weight: 0.7, outcome: 'correct' as const },
      { weight: 0.7, outcome: 'wrong' as const },
      { weight: 0.7, outcome: 'blank' as const },
    ];
    const attempt1B = [
      { weight: 0.3, outcome: 'correct' as const },
      { weight: 0.3, outcome: 'wrong' as const },
      { weight: 0.3, outcome: 'blank' as const },
    ];
    // Hand: A -> 0.7 / 1.4 = 50.00%; B -> 0.3 / 0.6 = 50.00%
    expect(calculateTopicAccuracy(attempt1A)).toBe(50);
    expect(calculateTopicAccuracy(attempt1B)).toBe(50);

    // Attempt 2: Q1 correct, Q2 correct, Q3 wrong (each split 0.7 A / 0.3 B)
    const attempt2A = [
      { weight: 0.7, outcome: 'correct' as const },
      { weight: 0.7, outcome: 'correct' as const },
      { weight: 0.7, outcome: 'wrong' as const },
    ];
    const attempt2B = [
      { weight: 0.3, outcome: 'correct' as const },
      { weight: 0.3, outcome: 'correct' as const },
      { weight: 0.3, outcome: 'wrong' as const },
    ];
    // Hand: A -> 1.4 / 2.1 = 66.666...% (66.67); B -> 0.6 / 0.9 = 66.666...% (66.67)
    expect(round2(calculateTopicAccuracy(attempt2A))).toBe(66.67);
    expect(round2(calculateTopicAccuracy(attempt2B))).toBe(66.67);

    // Cumulative (Attempts 1 + 2):
    //   A: correct = 2.1, total = 3.5, blank = 0.7 -> 2.1 / 3.5 = 60.00%
    //   B: correct = 0.9, total = 1.5, blank = 0.3 -> 0.9 / 1.5 = 60.00%
    expect(calculateTopicAccuracy([...attempt1A, ...attempt2A])).toBe(60);
    expect(calculateTopicAccuracy([...attempt1B, ...attempt2B])).toBe(60);
  });

  it('reconciles asymmetric 0.7 / 0.3 and 0.3 / 0.7 questions independently per topic', () => {
    // Q1 (0.7 A / 0.3 B): correct; Q2 (0.3 A / 0.7 B): wrong
    // Topic A: 0.7 / (0.7 + 0.3) = 70.00%; Topic B: 0.3 / (0.3 + 0.7) = 30.00%
    expect(
      calculateTopicAccuracy([
        { weight: 0.7, outcome: 'correct' },
        { weight: 0.3, outcome: 'wrong' },
      ]),
    ).toBe(70);
    expect(
      calculateTopicAccuracy([
        { weight: 0.3, outcome: 'correct' },
        { weight: 0.7, outcome: 'wrong' },
      ]),
    ).toBe(30);
  });

  it('keeps all-blank 0.7 / 0.3 splits as null (chưa đủ dữ liệu) without altering answered accuracy', () => {
    const blankA = [
      { weight: 0.7, outcome: 'blank' as const },
      { weight: 0.7, outcome: 'blank' as const },
    ];
    const blankB = [
      { weight: 0.3, outcome: 'blank' as const },
      { weight: 0.3, outcome: 'blank' as const },
    ];
    expect(calculateTopicAccuracy(blankA)).toBeNull();
    expect(calculateTopicAccuracy(blankB)).toBeNull();

    // Combining with answered 0.7 / 0.3 splits leaves accuracy unchanged.
    expect(
      calculateTopicAccuracy([
        { weight: 0.7, outcome: 'correct' },
        { weight: 0.7, outcome: 'wrong' },
        ...blankA,
      ]),
    ).toBe(50);
  });
});
