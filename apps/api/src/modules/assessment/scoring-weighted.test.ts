import { describe, expect, it } from 'vitest';
import { gradeAttemptAnswers, type ScorableQuestion } from './scoring';
import { WEIGHTED_FIVE_QUESTION_EXAM } from '@vact/shared/fixtures/scoring';

describe('T038.3 weighted-point exam scoring against hand-calculated fixtures', () => {
  for (const scenario of WEIGHTED_FIVE_QUESTION_EXAM.scenarios) {
    it(`matches hand-calculated table for ${WEIGHTED_FIVE_QUESTION_EXAM.id} / ${scenario.id}`, () => {
      const result = gradeAttemptAnswers(
        WEIGHTED_FIVE_QUESTION_EXAM.questions,
        scenario.answers,
      );
      expect(result).toEqual(scenario.expected);
    });
  }

  it('accumulates non-dyadic decimal weights accurately without IEEE-754 float drift', () => {
    const decimalQuestions: readonly ScorableQuestion[] = [
      {
        id: '00000000-0000-4000-8000-380399010000',
        points: 0.1,
        optionIds: ['a1', 'b1'],
        correctOptionId: 'a1',
      },
      {
        id: '00000000-0000-4000-8000-380399020000',
        points: 0.2,
        optionIds: ['a2', 'b2'],
        correctOptionId: 'a2',
      },
      {
        id: '00000000-0000-4000-8000-380399030000',
        points: 19.99,
        optionIds: ['a3', 'b3'],
        correctOptionId: 'a3',
      },
      {
        id: '00000000-0000-4000-8000-380399040000',
        points: 0.71,
        optionIds: ['a4', 'b4'],
        correctOptionId: 'a4',
      },
      {
        id: '00000000-0000-4000-8000-380399050000',
        points: 4,
        optionIds: ['a5', 'b5'],
        correctOptionId: 'a5',
      },
    ];

    const pointOnePlusTwo = gradeAttemptAnswers(decimalQuestions, [
      { attemptQuestionId: decimalQuestions[0].id, selectedOptionId: 'a1' },
      { attemptQuestionId: decimalQuestions[1].id, selectedOptionId: 'a2' },
      { attemptQuestionId: decimalQuestions[2].id, selectedOptionId: 'b3' },
      { attemptQuestionId: decimalQuestions[3].id, selectedOptionId: null },
      { attemptQuestionId: decimalQuestions[4].id, selectedOptionId: 'b5' },
    ]);
    expect(pointOnePlusTwo.rawScore).toBe(0.3);
    expect(pointOnePlusTwo.maxScore).toBe(25);
    expect(pointOnePlusTwo.correctCount).toBe(2);
    expect(pointOnePlusTwo.wrongCount).toBe(2);
    expect(pointOnePlusTwo.blankCount).toBe(1);

    const withNineteenNinetyNine = gradeAttemptAnswers(decimalQuestions, [
      { attemptQuestionId: decimalQuestions[0].id, selectedOptionId: 'a1' },
      { attemptQuestionId: decimalQuestions[1].id, selectedOptionId: 'a2' },
      { attemptQuestionId: decimalQuestions[2].id, selectedOptionId: 'a3' },
      { attemptQuestionId: decimalQuestions[3].id, selectedOptionId: null },
      { attemptQuestionId: decimalQuestions[4].id, selectedOptionId: null },
    ]);
    expect(withNineteenNinetyNine.rawScore).toBe(20.29);
    expect(withNineteenNinetyNine.maxScore).toBe(25);
    expect(withNineteenNinetyNine.correctCount).toBe(3);
    expect(withNineteenNinetyNine.wrongCount).toBe(0);
    expect(withNineteenNinetyNine.blankCount).toBe(2);
  });
});
