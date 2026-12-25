import { z } from 'zod';

export const questionDifficultySchema = z.enum(['easy', 'medium', 'hard']);
export type QuestionDifficulty = z.infer<typeof questionDifficultySchema>;

export const questionStatusSchema = z.enum(['draft', 'published', 'archived']);
export type QuestionStatus = z.infer<typeof questionStatusSchema>;

export const questionIdParamsSchema = z.object({
  id: z.string().uuid(),
});

export const saveQuestionDraftBodySchema = z
  .object({
    subjectId: z.string().uuid(),
    content: z.string().trim().min(1).max(20000),
    options: z.array(z.string().trim().min(1).max(4000)).min(2).max(8),
    correctOptionIndex: z.number().int().min(1),
    difficulty: questionDifficultySchema.nullable().optional(),
    explanation: z.string().trim().max(20000).nullable().optional(),
    hint: z.string().trim().max(4000).nullable().optional(),
    estimatedSeconds: z.number().int().positive().max(7200).nullable().optional(),
  })
  .strict()
  .refine((value) => value.correctOptionIndex <= value.options.length, {
    message: 'correctOptionIndex must reference an existing option',
    path: ['correctOptionIndex'],
  });
export type SaveQuestionDraftBody = z.infer<typeof saveQuestionDraftBodySchema>;

export const saveQuestionDraftResponseSchema = z.object({
  questionId: z.string().uuid(),
  questionVersionId: z.string().uuid(),
  versionNo: z.number().int().positive(),
  status: questionStatusSchema,
});
export type SaveQuestionDraftResponse = z.infer<
  typeof saveQuestionDraftResponseSchema
>;

export const authoringQuestionOptionSchema = z.object({
  id: z.string().uuid(),
  content: z.string().min(1),
  sortOrder: z.number().int().positive(),
});
export type AuthoringQuestionOption = z.infer<
  typeof authoringQuestionOptionSchema
>;

export const authoringQuestionSchema = z.object({
  questionId: z.string().uuid(),
  questionVersionId: z.string().uuid(),
  versionNo: z.number().int().positive(),
  subjectId: z.string().uuid(),
  content: z.string().min(1),
  difficulty: questionDifficultySchema.nullable(),
  explanation: z.string().nullable(),
  hint: z.string().nullable(),
  estimatedSeconds: z.number().int().positive().nullable(),
  status: questionStatusSchema,
  createdBy: z.string().uuid(),
  createdAt: z.string(),
  updatedAt: z.string(),
  options: z.array(authoringQuestionOptionSchema),
  correctOptionIndex: z.number().int().positive().nullable(),
});
export type AuthoringQuestion = z.infer<typeof authoringQuestionSchema>;

export const authoringQuestionsResponseSchema = z.object({
  items: z.array(authoringQuestionSchema),
});
export type AuthoringQuestionsResponse = z.infer<
  typeof authoringQuestionsResponseSchema
>;

export const createQuestionVersionResponseSchema = z.object({
  questionId: z.string().uuid(),
  questionVersionId: z.string().uuid(),
  versionNo: z.number().int().positive(),
  versionStatus: questionStatusSchema,
});
export type CreateQuestionVersionResponse = z.infer<
  typeof createQuestionVersionResponseSchema
>;

export const questionVersionSchema = z.object({
  questionVersionId: z.string().uuid(),
  versionNo: z.number().int().positive(),
  versionStatus: questionStatusSchema,
  subjectId: z.string().uuid(),
  content: z.string().min(1),
  difficulty: questionDifficultySchema.nullable(),
  explanation: z.string().nullable(),
  hint: z.string().nullable(),
  estimatedSeconds: z.number().int().positive().nullable(),
  createdAt: z.string(),
  options: z.array(authoringQuestionOptionSchema),
  correctOptionIndex: z.number().int().positive().nullable(),
});
export type QuestionVersion = z.infer<typeof questionVersionSchema>;

export const questionVersionsResponseSchema = z.object({
  items: z.array(questionVersionSchema),
});
export type QuestionVersionsResponse = z.infer<
  typeof questionVersionsResponseSchema
>;
