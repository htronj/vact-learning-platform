import { z } from 'zod';
import { questionDifficultySchema } from './questions';

export const mistakeStatusFilterSchema = z.enum([
  'all',
  'unresolved',
  'resolved',
  'due',
]);

export const mistakeSortSchema = z.enum([
  'last_wrong_desc',
  'wrong_count_desc',
  'next_review_asc',
]);

export const mistakeQuestionIdParamsSchema = z
  .object({
    questionId: z.string().uuid(),
  })
  .strict();

export const listMistakesQuerySchema = z
  .object({
    topicId: z.string().uuid().optional(),
    subjectId: z.string().uuid().optional(),
    status: mistakeStatusFilterSchema.default('all'),
    minWrongCount: z.coerce.number().int().min(1).default(1),
    sort: mistakeSortSchema.default('last_wrong_desc'),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    offset: z.coerce.number().int().min(0).default(0),
  })
  .strict();

export const mistakeListItemSchema = z
  .object({
    questionId: z.string().uuid(),
    questionVersionId: z.string().uuid(),
    versionNo: z.number().int().positive(),
    contentExcerpt: z.string(),
    difficulty: questionDifficultySchema.nullable(),
    subjectId: z.string().uuid(),
    subjectCode: z.string().min(1),
    subjectName: z.string().min(1),
    topicId: z.string().uuid().nullable(),
    topicName: z.string().nullable(),
    wrongCount: z.number().int().positive(),
    lastWrongAt: z.string().datetime({ offset: true }),
    resolvedAt: z.string().datetime({ offset: true }).nullable(),
    mistakeReason: z.string().nullable(),
    nextReviewAt: z.string().datetime({ offset: true }).nullable(),
    intervalDays: z.number().int().positive().nullable(),
    repetitionCount: z.number().int().nonnegative().nullable(),
    isDue: z.boolean(),
  })
  .strict();

export const listMistakesResponseSchema = z
  .object({
    items: z.array(mistakeListItemSchema),
    total: z.number().int().nonnegative(),
    limit: z.number().int().min(1).max(50),
    offset: z.number().int().nonnegative(),
    serverNow: z.string().datetime({ offset: true }),
  })
  .strict();

export const mistakeOptionSchema = z
  .object({
    id: z.string().uuid(),
    content: z.string(),
    sortOrder: z.number().int(),
  })
  .strict();

export const similarQuestionSchema = z
  .object({
    questionId: z.string().uuid(),
    questionVersionId: z.string().uuid(),
    contentExcerpt: z.string(),
    difficulty: questionDifficultySchema.nullable(),
    subjectCode: z.string().min(1),
    topicId: z.string().uuid(),
    topicName: z.string().min(1),
    hasAttempted: z.boolean(),
    everWrong: z.boolean(),
  })
  .strict();

export const mistakeDetailResponseSchema = z
  .object({
    questionId: z.string().uuid(),
    questionVersionId: z.string().uuid(),
    versionNo: z.number().int().positive(),
    attemptId: z.string().uuid(),
    attemptQuestionId: z.string().uuid(),
    subjectId: z.string().uuid(),
    subjectCode: z.string().min(1),
    subjectName: z.string().min(1),
    topicId: z.string().uuid().nullable(),
    topicName: z.string().nullable(),
    difficulty: questionDifficultySchema.nullable(),
    content: z.string(),
    groupTitle: z.string().nullable(),
    groupContent: z.string().nullable(),
    options: z.array(mistakeOptionSchema),
    selectedOptionId: z.string().uuid().nullable(),
    wrongCount: z.number().int().positive(),
    lastWrongAt: z.string().datetime({ offset: true }),
    resolvedAt: z.string().datetime({ offset: true }).nullable(),
    mistakeReason: z.string().nullable(),
    nextReviewAt: z.string().datetime({ offset: true }).nullable(),
    intervalDays: z.number().int().positive().nullable(),
    repetitionCount: z.number().int().nonnegative().nullable(),
    feedbackReleased: z.boolean(),
    feedbackReleaseAt: z.string().datetime({ offset: true }).nullable(),
    // Physically omitted when feedbackReleased === false.
    correctOptionId: z.string().uuid().nullable().optional(),
    explanation: z.string().nullable().optional(),
    hint: z.string().nullable().optional(),
    similarQuestions: z.array(similarQuestionSchema),
    similarNotice: z.string().nullable(),
    serverNow: z.string().datetime({ offset: true }),
  })
  .strict();

export const setMistakeReasonBodySchema = z
  .object({
    reason: z.string().trim().min(1).max(500).nullable(),
  })
  .strict();

export const setMistakeReasonResponseSchema = z
  .object({
    questionId: z.string().uuid(),
    mistakeReason: z.string().nullable(),
  })
  .strict();

export const startMistakeReviewBodySchema = z
  .object({
    questionIds: z.array(z.string().uuid()).min(1).max(50),
  })
  .strict();

export const startMistakeReviewHeadersSchema = z.object({
  'idempotency-key': z.string().trim().min(1).max(128).optional(),
});

export const startMistakeReviewResponseSchema = z
  .object({
    attemptId: z.string().uuid(),
    mode: z.literal('MISTAKE_REVIEW'),
    status: z.enum(['IN_PROGRESS', 'SUBMITTED', 'EXPIRED', 'GRADED']),
    examVersionId: z.null(),
    questionCount: z.number().int().min(1).max(50),
    maxScore: z.number().positive(),
    serverNow: z.string().datetime({ offset: true }),
    isReplay: z.boolean(),
  })
  .strict();

export type MistakeStatusFilter = z.infer<typeof mistakeStatusFilterSchema>;
export type MistakeSort = z.infer<typeof mistakeSortSchema>;
export type ListMistakesQuery = z.infer<typeof listMistakesQuerySchema>;
export type MistakeListItem = z.infer<typeof mistakeListItemSchema>;
export type ListMistakesResponse = z.infer<typeof listMistakesResponseSchema>;
export type MistakeOption = z.infer<typeof mistakeOptionSchema>;
export type SimilarQuestion = z.infer<typeof similarQuestionSchema>;
export type MistakeDetailResponse = z.infer<typeof mistakeDetailResponseSchema>;
export type SetMistakeReasonBody = z.infer<typeof setMistakeReasonBodySchema>;
export type SetMistakeReasonResponse = z.infer<
  typeof setMistakeReasonResponseSchema
>;
export type StartMistakeReviewBody = z.infer<
  typeof startMistakeReviewBodySchema
>;
export type StartMistakeReviewResponse = z.infer<
  typeof startMistakeReviewResponseSchema
>;
