import { ALL_SCORING_FIXTURE_EXAMS } from '@vact/shared/fixtures/scoring';
import { describe, expect, it } from 'vitest';
import { gradeAttemptAnswers } from '../assessment/scoring';
import { reconcileSubjectAccuracy } from './subject-accuracy';

// Map the 5 questions across all 4 V-ACT subjects (math x2, vi, en, sci).
const SUBJECT_SLOTS = ['vi', 'en', 'math', 'math', 'sci'] as const;

const EXPECTED_ACCURACY: Record<string, number | null> = {
  mixed_2c_2w_1b: 50,
  all_correct: 100,
  all_wrong: 0,
  all_blank: null,
  practice_3c_1w_1b: 75,
  weighted_mixed: 75,
  weighted_decimal_edges: 50,
};

describe('T040.3 subject accuracy reconciliation against T038 fixtures', () => {
  it('reconciles every T038 fixture exam and scenario with exact section sums, scores, accuracy, and blanks', () => {
    for (const exam of ALL_SCORING_FIXTURE_EXAMS) {
      for (const scenario of exam.scenarios) {
        const graded = gradeAttemptAnswers(exam.questions, scenario.answers);
        const byQuestion = new Map(exam.questions.map((q) => [q.id, q]));

        const reconciled = reconcileSubjectAccuracy(
          graded.items.map((item, idx) => ({
            subjectCode: SUBJECT_SLOTS[idx],
            outcome: item.outcome,
            awardedPoints: item.awardedPoints,
            maxPoints: byQuestion.get(item.attemptQuestionId)!.points,
          })),
          scenario.expected,
        );

        expect(reconciled.matchesExpected, scenario.id).toBe(true);
        expect(reconciled.rawScore, scenario.id).toBe(
          scenario.expected.rawScore,
        );
        expect(reconciled.maxScore, scenario.id).toBe(
          scenario.expected.maxScore,
        );
        expect(reconciled.totalCorrect, scenario.id).toBe(
          scenario.expected.correctCount,
        );
        expect(reconciled.totalWrong, scenario.id).toBe(
          scenario.expected.wrongCount,
        );
        expect(reconciled.totalBlank, scenario.id).toBe(
          scenario.expected.blankCount,
        );
        expect(reconciled.totalAnswered, scenario.id).toBe(
          scenario.expected.correctCount + scenario.expected.wrongCount,
        );
        expect(reconciled.accuracy, scenario.id).toBe(
          EXPECTED_ACCURACY[scenario.id],
        );

        const sumSectionRaw = reconciled.sections.reduce(
          (sum, s) => sum + Math.round(s.rawScore * 100),
          0,
        );
        const sumSectionMax = reconciled.sections.reduce(
          (sum, s) => sum + Math.round(s.maxScore * 100),
          0,
        );
        const sumSectionBlank = reconciled.sections.reduce(
          (sum, s) => sum + s.totalBlank,
          0,
        );
        expect(sumSectionRaw / 100, scenario.id).toBe(reconciled.rawScore);
        expect(sumSectionMax / 100, scenario.id).toBe(reconciled.maxScore);
        expect(sumSectionBlank, scenario.id).toBe(reconciled.totalBlank);

        if (reconciled.totalAnswered === 0) {
          expect(reconciled.accuracy).toBeNull();
          for (const section of reconciled.sections) {
            expect(section.accuracy).toBeNull();
            expect(section.totalAnswered).toBe(0);
          }
        }
      }
    }
  });

  it('reconciles hand-calculated per-section accuracy for mixed_2c_2w_1b and weighted_mixed', () => {
    const uniform = ALL_SCORING_FIXTURE_EXAMS.find(
      (e) => e.id === 'uniform-5q-mock',
    )!;
    const mixed = uniform.scenarios.find((s) => s.id === 'mixed_2c_2w_1b')!;
    const mixedResult = reconcileSubjectAccuracy(
      mixed.expected.items.map((item, idx) => ({
        subjectCode: SUBJECT_SLOTS[idx],
        outcome: item.outcome,
        awardedPoints: item.awardedPoints,
        maxPoints: uniform.questions[idx].points,
      })),
      mixed.expected,
    );

    // vi: Q1 correct -> 100%, en: Q2 wrong -> 0%, math: Q3 correct + Q4 wrong -> 50%, sci: Q5 blank -> null
    expect(mixedResult.sections).toEqual([
      {
        subjectCode: 'en',
        totalAnswered: 1,
        totalCorrect: 0,
        totalWrong: 1,
        totalBlank: 0,
        accuracy: 0,
        rawScore: 0,
        maxScore: 10,
      },
      {
        subjectCode: 'math',
        totalAnswered: 2,
        totalCorrect: 1,
        totalWrong: 1,
        totalBlank: 0,
        accuracy: 50,
        rawScore: 10,
        maxScore: 20,
      },
      {
        subjectCode: 'sci',
        totalAnswered: 0,
        totalCorrect: 0,
        totalWrong: 0,
        totalBlank: 1,
        accuracy: null,
        rawScore: 0,
        maxScore: 10,
      },
      {
        subjectCode: 'vi',
        totalAnswered: 1,
        totalCorrect: 1,
        totalWrong: 0,
        totalBlank: 0,
        accuracy: 100,
        rawScore: 10,
        maxScore: 10,
      },
    ]);
    expect(mixedResult.accuracy).toBe(50);

    const weighted = ALL_SCORING_FIXTURE_EXAMS.find(
      (e) => e.id === 'weighted-5q',
    )!;
    const wMixed = weighted.scenarios.find((s) => s.id === 'weighted_mixed')!;
    const wResult = reconcileSubjectAccuracy(
      wMixed.expected.items.map((item, idx) => ({
        subjectCode: SUBJECT_SLOTS[idx],
        outcome: item.outcome,
        awardedPoints: item.awardedPoints,
        maxPoints: weighted.questions[idx].points,
      })),
      wMixed.expected,
    );
    // 3 correct / 4 answered = 75.00%, 1 blank (Q4 math), rawScore = 37.5 / 65
    expect(wResult.accuracy).toBe(75);
    expect(wResult.rawScore).toBe(37.5);
    expect(wResult.maxScore).toBe(65);
    expect(wResult.totalBlank).toBe(1);
    const mathSection = wResult.sections.find((s) => s.subjectCode === 'math')!;
    expect(mathSection).toMatchObject({
      totalAnswered: 1,
      totalCorrect: 1,
      totalWrong: 0,
      totalBlank: 1,
      accuracy: 100,
      rawScore: 20,
      maxScore: 32.5,
    });
  });

  it('matches PostgreSQL half-away-from-zero rounding on exact .xx5 midpoints and avoids float drift on 0.1 + 0.2', () => {
    // 1 / 800 * 100 = 0.125 -> half-away-from-zero gives 0.13 (half-even would give 0.12)
    const midpointItems = [
      {
        subjectCode: 'math',
        outcome: 'correct' as const,
        awardedPoints: 0.1,
        maxPoints: 0.1,
      },
      ...Array.from({ length: 799 }, () => ({
        subjectCode: 'math',
        outcome: 'wrong' as const,
        awardedPoints: 0,
        maxPoints: 0.1,
      })),
    ];
    const midpointResult = reconcileSubjectAccuracy(midpointItems);
    expect(midpointResult.accuracy).toBe(0.13);
    expect(midpointResult.sections[0].accuracy).toBe(0.13);

    const driftResult = reconcileSubjectAccuracy([
      {
        subjectCode: 'en',
        outcome: 'correct',
        awardedPoints: 0.1,
        maxPoints: 0.1,
      },
      {
        subjectCode: 'vi',
        outcome: 'correct',
        awardedPoints: 0.2,
        maxPoints: 0.2,
      },
    ]);
    expect(driftResult.rawScore).toBe(0.3);
    expect(driftResult.maxScore).toBe(0.3);
  });

  it('flags mismatched expected totals as matchesExpected = false', () => {
    const result = reconcileSubjectAccuracy(
      [
        {
          subjectCode: 'math',
          outcome: 'correct',
          awardedPoints: 10,
          maxPoints: 10,
        },
      ],
      {
        rawScore: 9,
        maxScore: 10,
        correctCount: 1,
        wrongCount: 0,
        blankCount: 0,
      },
    );
    expect(result.matchesExpected).toBe(false);
  });

  it('rejects negative points, >2 decimals, NaN, awardedPoints > maxPoints, and non-zero wrong/blank points', () => {
    expect(() =>
      reconcileSubjectAccuracy([
        {
          subjectCode: 'math',
          outcome: 'correct',
          awardedPoints: 12,
          maxPoints: 10,
        },
      ]),
    ).toThrow(RangeError);
    expect(() =>
      reconcileSubjectAccuracy([
        {
          subjectCode: 'math',
          outcome: 'correct',
          awardedPoints: -1,
          maxPoints: 10,
        },
      ]),
    ).toThrow(RangeError);
    expect(() =>
      reconcileSubjectAccuracy([
        {
          subjectCode: 'math',
          outcome: 'correct',
          awardedPoints: 0,
          maxPoints: -5,
        },
      ]),
    ).toThrow(RangeError);
    expect(() =>
      reconcileSubjectAccuracy([
        {
          subjectCode: 'math',
          outcome: 'correct',
          awardedPoints: 1.234,
          maxPoints: 10,
        },
      ]),
    ).toThrow(RangeError);
    expect(() =>
      reconcileSubjectAccuracy([
        {
          subjectCode: 'math',
          outcome: 'correct',
          awardedPoints: Number.NaN,
          maxPoints: 10,
        },
      ]),
    ).toThrow(RangeError);
    expect(() =>
      reconcileSubjectAccuracy([
        {
          subjectCode: 'math',
          outcome: 'wrong',
          awardedPoints: 5,
          maxPoints: 10,
        },
      ]),
    ).toThrow(RangeError);
    expect(() =>
      reconcileSubjectAccuracy([
        {
          subjectCode: 'math',
          outcome: 'blank',
          awardedPoints: 1,
          maxPoints: 10,
        },
      ]),
    ).toThrow(RangeError);
  });
});
