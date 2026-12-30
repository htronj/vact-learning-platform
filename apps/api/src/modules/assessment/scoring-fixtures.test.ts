import { describe, expect, it } from 'vitest';
import {
  ALL_SCORING_FIXTURE_EXAMS,
  PRACTICE_FIVE_QUESTION_EXAM,
  UNIFORM_FIVE_QUESTION_EXAM,
  WEIGHTED_FIVE_QUESTION_EXAM,
} from '@vact/shared/fixtures/scoring';

describe('T038.1 hand-calculated 5-question scoring fixtures', () => {
  it('defines unique question and option UUIDs with valid answer keys across all exams', () => {
    const seenIds = new Set<string>();

    for (const exam of ALL_SCORING_FIXTURE_EXAMS) {
      expect(exam.questions).toHaveLength(5);

      exam.questions.forEach((question, idx) => {
        expect(question.sortOrder).toBe(idx + 1);
        expect(question.points).toBeGreaterThan(0);
        expect(seenIds.has(question.id)).toBe(false);
        seenIds.add(question.id);

        expect(question.optionIds).toHaveLength(4);
        for (const optionId of question.optionIds) {
          expect(seenIds.has(optionId)).toBe(false);
          seenIds.add(optionId);
        }
        expect(question.optionIds).toContain(question.correctOptionId);
      });
    }
  });

  it('keeps scenario answers and expected rows structurally aligned with exact tallied counts and totals', () => {
    const toHundredths = (value: number) => Math.round(value * 100);
    const seenExamIds = new Set<string>();

    for (const exam of ALL_SCORING_FIXTURE_EXAMS) {
      expect(seenExamIds.has(exam.id)).toBe(false);
      seenExamIds.add(exam.id);

      const expectedMaxHundredths = exam.questions.reduce(
        (sum, q) => sum + toHundredths(q.points),
        0,
      );
      expect(expectedMaxHundredths).toBe(toHundredths(exam.expectedMaxScore));

      const byQuestion = new Map(exam.questions.map((q) => [q.id, q]));
      const seenScenarioIds = new Set<string>();

      for (const scenario of exam.scenarios) {
        expect(seenScenarioIds.has(scenario.id)).toBe(false);
        seenScenarioIds.add(scenario.id);
        expect(scenario.answers).toHaveLength(exam.questions.length);
        expect(scenario.expected.items).toHaveLength(exam.questions.length);

        const seenAnswers = new Set<string>();
        const { rawScore, correctCount, wrongCount, blankCount, maxScore } =
          scenario.expected;
        expect(correctCount + wrongCount + blankCount).toBe(
          exam.questions.length,
        );
        expect(maxScore).toBe(exam.expectedMaxScore);

        let talliedCorrect = 0;
        let talliedWrong = 0;
        let talliedBlank = 0;
        let talliedHundredths = 0;

        scenario.answers.forEach((answer, idx) => {
          expect(seenAnswers.has(answer.attemptQuestionId)).toBe(false);
          seenAnswers.add(answer.attemptQuestionId);

          const question = byQuestion.get(answer.attemptQuestionId);
          expect(question).toBeDefined();

          const expectedItem = scenario.expected.items[idx];
          expect(expectedItem.attemptQuestionId).toBe(answer.attemptQuestionId);
          expect(expectedItem.selectedOptionId).toBe(answer.selectedOptionId);

          if (answer.selectedOptionId === null) {
            expect(expectedItem.outcome).toBe('blank');
            expect(expectedItem.isCorrect).toBe(false);
            expect(expectedItem.awardedPoints).toBe(0);
            talliedBlank += 1;
          } else {
            expect(question!.optionIds).toContain(answer.selectedOptionId);
            if (answer.selectedOptionId === question!.correctOptionId) {
              expect(expectedItem.outcome).toBe('correct');
              expect(expectedItem.isCorrect).toBe(true);
              expect(expectedItem.awardedPoints).toBe(question!.points);
              talliedCorrect += 1;
            } else {
              expect(expectedItem.outcome).toBe('wrong');
              expect(expectedItem.isCorrect).toBe(false);
              expect(expectedItem.awardedPoints).toBe(0);
              talliedWrong += 1;
            }
          }
          talliedHundredths += toHundredths(expectedItem.awardedPoints);
        });

        expect(talliedCorrect).toBe(correctCount);
        expect(talliedWrong).toBe(wrongCount);
        expect(talliedBlank).toBe(blankCount);
        expect(talliedHundredths).toBe(toHundredths(rawScore));
      }
    }
  });

  it('pins the expected exam-level maxScore literals', () => {
    expect(UNIFORM_FIVE_QUESTION_EXAM.expectedMaxScore).toBe(50);
    expect(PRACTICE_FIVE_QUESTION_EXAM.expectedMaxScore).toBe(5);
    expect(WEIGHTED_FIVE_QUESTION_EXAM.expectedMaxScore).toBe(65);
  });
});
