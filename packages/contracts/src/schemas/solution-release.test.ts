import { describe, expect, it } from 'vitest';
import {
  canRevealSolution,
  projectQuestionForAudience,
  studentQuestionDtoSchema,
  type InternalQuestionRecord,
} from './solution-release';

const internalFixture: InternalQuestionRecord = {
  questionVersionId: '00000000-0000-4000-8000-000000002751',
  content: 'Tính đạo hàm của $f(x) = x^2$.',
  options: [
    {
      id: '00000000-0000-4000-8000-000000002761',
      content: '$2x$',
      sortOrder: 1,
    },
    {
      id: '00000000-0000-4000-8000-000000002762',
      content: '$x$',
      sortOrder: 2,
    },
  ],
  difficulty: 'easy',
  estimatedSeconds: 30,
  correctOptionId: '00000000-0000-4000-8000-000000002761',
  explanation: 'Áp dụng công thức $(x^n)\\prime = n x^{n-1}$.',
  hint: 'Dùng quy tắc lũy thừa.',
  scoringRuleVersion: 'v1',
};

const forbiddenKeys = [
  'correctOptionId',
  'correctOptionIndex',
  'explanation',
  'hint',
  'scoringRuleVersion',
  'isCorrect',
  'solution',
];

function expectNoProtectedFields(payload: unknown) {
  const serialized = JSON.stringify(payload);
  for (const key of forbiddenKeys) {
    expect(serialized).not.toContain(`"${key}"`);
  }
  expect(studentQuestionDtoSchema.safeParse(payload).success).toBe(true);
}

describe('T027.3 solution release policy & student DTO isolation', () => {
  it('suppresses solution and protected keys completely while exam is open even if policy flags are true', () => {
    const policy = { scoreReleased: true, feedbackReleased: true };
    expect(canRevealSolution('exam_in_progress', policy)).toBe(false);
    expect(canRevealSolution('exam_submitted_hidden', policy)).toBe(false);
    expect(canRevealSolution('practice_unchecked', policy)).toBe(false);

    expectNoProtectedFields(
      projectQuestionForAudience(internalFixture, 'exam_in_progress', policy),
    );
    expectNoProtectedFields(
      projectQuestionForAudience(
        internalFixture,
        'exam_submitted_hidden',
        policy,
      ),
    );
    expectNoProtectedFields(
      projectQuestionForAudience(internalFixture, 'practice_unchecked', policy),
    );
  });

  it('keeps detailed solution hidden when only scoreReleased is true (separate decisions)', () => {
    const scoreOnlyPolicy = { scoreReleased: true, feedbackReleased: false };
    expect(canRevealSolution('exam_released', scoreOnlyPolicy)).toBe(false);
    expect(canRevealSolution('practice_checked', scoreOnlyPolicy)).toBe(false);

    expectNoProtectedFields(
      projectQuestionForAudience(
        internalFixture,
        'exam_released',
        scoreOnlyPolicy,
      ),
    );
    expectNoProtectedFields(
      projectQuestionForAudience(
        internalFixture,
        'practice_checked',
        scoreOnlyPolicy,
      ),
    );
  });

  it('exposes solution only for teacher preview or after feedbackReleased is permitted', () => {
    const teacherOut = projectQuestionForAudience(
      internalFixture,
      'teacher_preview',
      { scoreReleased: false, feedbackReleased: false },
    );
    expect('solution' in teacherOut).toBe(true);
    if ('solution' in teacherOut) {
      expect(teacherOut.solution).toEqual({
        correctOptionId: internalFixture.correctOptionId,
        explanation: internalFixture.explanation,
        hint: internalFixture.hint,
      });
    }
    expect(JSON.stringify(teacherOut)).not.toContain('"scoringRuleVersion"');

    const releasedOut = projectQuestionForAudience(
      internalFixture,
      'exam_released',
      { scoreReleased: true, feedbackReleased: true },
    );
    expect('solution' in releasedOut).toBe(true);

    const practiceOut = projectQuestionForAudience(
      internalFixture,
      'practice_checked',
      { scoreReleased: false, feedbackReleased: true },
    );
    expect('solution' in practiceOut).toBe(true);
  });

  it('strict studentQuestionDtoSchema rejects leaked solution or grading fields', () => {
    expect(
      studentQuestionDtoSchema.safeParse({
        questionVersionId: internalFixture.questionVersionId,
        content: internalFixture.content,
        options: internalFixture.options,
        difficulty: internalFixture.difficulty,
        estimatedSeconds: internalFixture.estimatedSeconds,
        explanation: 'leaked',
      }).success,
    ).toBe(false);

    expect(
      studentQuestionDtoSchema.safeParse({
        questionVersionId: internalFixture.questionVersionId,
        content: internalFixture.content,
        options: internalFixture.options,
        difficulty: internalFixture.difficulty,
        estimatedSeconds: internalFixture.estimatedSeconds,
        correctOptionId: internalFixture.correctOptionId,
      }).success,
    ).toBe(false);

    expect(
      studentQuestionDtoSchema.safeParse({
        questionVersionId: internalFixture.questionVersionId,
        content: internalFixture.content,
        options: [
          { ...internalFixture.options[0]!, isCorrect: true },
          internalFixture.options[1]!,
        ],
        difficulty: internalFixture.difficulty,
        estimatedSeconds: internalFixture.estimatedSeconds,
      }).success,
    ).toBe(false);
  });
});
