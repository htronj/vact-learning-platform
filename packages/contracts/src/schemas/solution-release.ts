import { z } from 'zod';
import {
  authoringQuestionOptionSchema,
  questionDifficultySchema,
} from './questions';

/**
 * Viewing contexts governing whether answer keys, hints, and explanations may
 * be exposed (Word §13, §31, AGENTS.md business rules).
 */
export const solutionViewContextSchema = z.enum([
  'teacher_preview',
  'exam_in_progress',
  'exam_submitted_hidden',
  'exam_released',
  'practice_unchecked',
  'practice_checked',
]);
export type SolutionViewContext = z.infer<typeof solutionViewContextSchema>;

/**
 * Score release and detailed feedback release are independent decisions:
 * releasing a score alone must never reveal explanations or answer keys.
 */
export const releasePolicySchema = z
  .object({
    scoreReleased: z.boolean(),
    feedbackReleased: z.boolean(),
  })
  .strict();
export type ReleasePolicy = z.infer<typeof releasePolicySchema>;

export const studentQuestionDtoSchema = z
  .object({
    questionVersionId: z.string().uuid(),
    content: z.string().min(1),
    options: z.array(authoringQuestionOptionSchema.strict()),
    difficulty: questionDifficultySchema.nullable(),
    estimatedSeconds: z.number().int().positive().nullable(),
  })
  .strict();
export type StudentQuestionDto = z.infer<typeof studentQuestionDtoSchema>;

export const releasedSolutionSchema = z
  .object({
    correctOptionId: z.string().uuid(),
    explanation: z.string().nullable(),
    hint: z.string().nullable(),
  })
  .strict();
export type ReleasedSolution = z.infer<typeof releasedSolutionSchema>;

export interface InternalQuestionRecord extends StudentQuestionDto {
  correctOptionId: string;
  explanation: string | null;
  hint: string | null;
  scoringRuleVersion: string;
}

export type ProjectedQuestionPayload =
  StudentQuestionDto | (StudentQuestionDto & { solution: ReleasedSolution });

export function canRevealSolution(
  context: SolutionViewContext,
  policy: ReleasePolicy,
): boolean {
  switch (context) {
    case 'teacher_preview':
      return true;
    case 'exam_in_progress':
    case 'exam_submitted_hidden':
    case 'practice_unchecked':
      return false;
    case 'exam_released':
    case 'practice_checked':
      return policy.feedbackReleased;
    default:
      return false;
  }
}

/**
 * Projects an internal question record into a safe outbound DTO.
 * Protected fields are omitted completely (never serialized as null/undefined)
 * whenever the release policy denies feedback.
 */
export function projectQuestionForAudience(
  record: InternalQuestionRecord,
  context: SolutionViewContext,
  policy: ReleasePolicy,
): ProjectedQuestionPayload {
  const publicFields: StudentQuestionDto = {
    questionVersionId: record.questionVersionId,
    content: record.content,
    options: record.options.map((opt) => ({
      id: opt.id,
      content: opt.content,
      sortOrder: opt.sortOrder,
    })),
    difficulty: record.difficulty,
    estimatedSeconds: record.estimatedSeconds,
  };

  if (!canRevealSolution(context, policy)) {
    return publicFields;
  }

  return {
    ...publicFields,
    solution: {
      correctOptionId: record.correctOptionId,
      explanation: record.explanation,
      hint: record.hint,
    },
  };
}
