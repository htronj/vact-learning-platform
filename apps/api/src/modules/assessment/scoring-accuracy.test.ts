import { describe, expect, it } from 'vitest';
import { AttemptScoringError, gradeAttemptAnswers } from './scoring';
import {
  PRACTICE_FIVE_QUESTION_EXAM,
  UNIFORM_FIVE_QUESTION_EXAM,
} from '@vact/shared/fixtures/scoring';

describe('T038.2 correct, wrong, and blank scoring against hand-calculated fixtures', () => {
  for (const exam of [
    UNIFORM_FIVE_QUESTION_EXAM,
    PRACTICE_FIVE_QUESTION_EXAM,
  ]) {
    for (const scenario of exam.scenarios) {
      it(`matches hand-calculated table for ${exam.id} / ${scenario.id}`, () => {
        const result = gradeAttemptAnswers(exam.questions, scenario.answers);
        expect(result).toEqual(scenario.expected);
      });
    }
  }

  it('treats omitted answers identically to null (blank, isCorrect=false, awardedPoints=0)', () => {
    const [q1, q2, q3] = UNIFORM_FIVE_QUESTION_EXAM.questions;
    const result = gradeAttemptAnswers(
      [q1, q2, q3],
      [
        { attemptQuestionId: q1.id, selectedOptionId: q1.correctOptionId },
        { attemptQuestionId: q2.id, selectedOptionId: q2.optionIds[0] },
      ],
    );

    expect(result).toEqual({
      rawScore: 10,
      maxScore: 30,
      correctCount: 1,
      wrongCount: 1,
      blankCount: 1,
      items: [
        {
          attemptQuestionId: q1.id,
          selectedOptionId: q1.correctOptionId,
          outcome: 'correct',
          isCorrect: true,
          awardedPoints: 10,
        },
        {
          attemptQuestionId: q2.id,
          selectedOptionId: q2.optionIds[0],
          outcome: 'wrong',
          isCorrect: false,
          awardedPoints: 0,
        },
        {
          attemptQuestionId: q3.id,
          selectedOptionId: null,
          outcome: 'blank',
          isCorrect: false,
          awardedPoints: 0,
        },
      ],
    });
  });

  it('fails closed with stable error codes on integrity violations and invalid point boundaries', () => {
    const [q1, q2] = UNIFORM_FIVE_QUESTION_EXAM.questions;

    const expectScoringError = (
      fn: () => unknown,
      expectedCode: AttemptScoringError['code'],
    ) => {
      try {
        fn();
        expect.unreachable(`Expected AttemptScoringError(${expectedCode})`);
      } catch (error) {
        expect(error).toBeInstanceOf(AttemptScoringError);
        expect((error as AttemptScoringError).code).toBe(expectedCode);
      }
    };

    expectScoringError(() => gradeAttemptAnswers([], []), 'EMPTY_ATTEMPT');
    expectScoringError(
      () => gradeAttemptAnswers([{ ...q1, correctOptionId: null }], []),
      'MISSING_ANSWER_KEY',
    );
    expectScoringError(
      () =>
        gradeAttemptAnswers([{ ...q1, correctOptionId: q2.optionIds[0] }], []),
      'MISSING_ANSWER_KEY',
    );
    expectScoringError(
      () =>
        gradeAttemptAnswers(
          [q1],
          [{ attemptQuestionId: q1.id, selectedOptionId: q2.optionIds[0] }],
        ),
      'INVALID_OPTION',
    );
    expectScoringError(
      () =>
        gradeAttemptAnswers(
          [q1],
          [{ attemptQuestionId: q2.id, selectedOptionId: null }],
        ),
      'UNKNOWN_QUESTION',
    );
    expectScoringError(
      () => gradeAttemptAnswers([q1, q1], []),
      'DUPLICATE_QUESTION',
    );
    expectScoringError(
      () =>
        gradeAttemptAnswers(
          [q1],
          [
            { attemptQuestionId: q1.id, selectedOptionId: null },
            { attemptQuestionId: q1.id, selectedOptionId: q1.correctOptionId },
          ],
        ),
      'DUPLICATE_ANSWER',
    );

    for (const badPoints of [
      0,
      -1,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      1.234,
      10.005,
      1e-9,
      1.000000001,
      1e20,
    ]) {
      expectScoringError(
        () => gradeAttemptAnswers([{ ...q1, points: badPoints }], []),
        'INVALID_POINTS',
      );
    }
  });
});
