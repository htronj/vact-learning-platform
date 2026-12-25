import { z } from 'zod';
import { questionStatusSchema } from './questions';

export const questionGroupIdParamsSchema = z.object({
  id: z.string().uuid(),
});

export const saveQuestionGroupDraftBodySchema = z
  .object({
    title: z.string().trim().max(300).nullable().optional(),
    content: z.string().trim().min(1).max(40000),
  })
  .strict();
export type SaveQuestionGroupDraftBody = z.infer<
  typeof saveQuestionGroupDraftBodySchema
>;

export const saveQuestionGroupDraftResponseSchema = z.object({
  groupId: z.string().uuid(),
  groupVersionId: z.string().uuid(),
  versionNo: z.number().int().positive(),
  versionStatus: questionStatusSchema,
  status: questionStatusSchema,
});
export type SaveQuestionGroupDraftResponse = z.infer<
  typeof saveQuestionGroupDraftResponseSchema
>;

export const createQuestionGroupVersionResponseSchema = z.object({
  groupId: z.string().uuid(),
  groupVersionId: z.string().uuid(),
  versionNo: z.number().int().positive(),
  versionStatus: questionStatusSchema,
});
export type CreateQuestionGroupVersionResponse = z.infer<
  typeof createQuestionGroupVersionResponseSchema
>;

export const questionGroupSummarySchema = z.object({
  groupId: z.string().uuid(),
  groupVersionId: z.string().uuid(),
  versionNo: z.number().int().positive(),
  versionStatus: questionStatusSchema,
  title: z.string().nullable(),
  content: z.string().min(1),
  status: questionStatusSchema,
  createdBy: z.string().uuid(),
  createdAt: z.string(),
  updatedAt: z.string(),
  questionCount: z.number().int().nonnegative(),
});
export type QuestionGroupSummary = z.infer<typeof questionGroupSummarySchema>;

export const questionGroupsResponseSchema = z.object({
  items: z.array(questionGroupSummarySchema),
});
export type QuestionGroupsResponse = z.infer<
  typeof questionGroupsResponseSchema
>;

export const questionGroupVersionSchema = z.object({
  groupVersionId: z.string().uuid(),
  versionNo: z.number().int().positive(),
  versionStatus: questionStatusSchema,
  title: z.string().nullable(),
  content: z.string().min(1),
  createdAt: z.string(),
  questionCount: z.number().int().nonnegative(),
});
export type QuestionGroupVersion = z.infer<typeof questionGroupVersionSchema>;

export const questionGroupVersionsResponseSchema = z.object({
  items: z.array(questionGroupVersionSchema),
});
export type QuestionGroupVersionsResponse = z.infer<
  typeof questionGroupVersionsResponseSchema
>;
