import { z } from 'zod';

export const studyPlanTaskTypeSchema = z.enum([
  'theory',
  'practice',
  'review',
  'retest',
]);

export const studyPlanItemStatusSchema = z.enum([
  'pending',
  'in_progress',
  'completed',
  'skipped',
]);

export const studyPlanStatusSchema = z.enum([
  'active',
  'completed',
  'archived',
]);

export const recommendationTypeSchema = z.enum([
  'priority',
  'normal',
  'maintain',
  'diagnostic',
]);

export const studyPlanItemSchema = z
  .object({
    id: z.string().uuid(),
    topicId: z.string().uuid(),
    topicName: z.string().min(1),
    subjectCode: z.string().min(1),
    lessonId: z.string().uuid().nullable(),
    lessonTitle: z.string().nullable(),
    taskType: studyPlanTaskTypeSchema,
    scheduledDate: z.string().date(),
    targetQuestions: z.number().int().nonnegative(),
    reason: z.string().min(1),
    status: studyPlanItemStatusSchema,
  })
  .strict();

export const studyPlanSchema = z
  .object({
    id: z.string().uuid(),
    title: z.string().min(1),
    startDate: z.string().date(),
    endDate: z.string().date(),
    status: studyPlanStatusSchema,
    algorithmVersion: z.string().min(1),
    generatedAt: z.string().datetime({ offset: true }),
    items: z.array(studyPlanItemSchema),
  })
  .strict();

export const persistedRecommendationSchema = z
  .object({
    id: z.string().uuid(),
    topicId: z.string().uuid(),
    topicName: z.string().min(1),
    subjectCode: z.string().min(1),
    recommendationType: recommendationTypeSchema,
    priorityScore: z.number().min(0).max(100).nullable(),
    reason: z.string().min(1),
    status: z.enum(['active', 'accepted', 'dismissed', 'completed']),
    algorithmVersion: z.string().min(1),
    createdAt: z.string().datetime({ offset: true }),
  })
  .strict();

export const studyPlanSettingsSchema = z
  .object({
    targetScore: z.number().nonnegative().nullable(),
    examDate: z.string().date().nullable(),
    dailyStudyMinutes: z.number().int().nonnegative().nullable(),
    timeZone: z.string().min(1).default('Asia/Ho_Chi_Minh'),
  })
  .strict();

export const studentStudyPlanResponseSchema = z
  .object({
    plan: studyPlanSchema.nullable(),
    recommendations: z.array(persistedRecommendationSchema),
    settings: studyPlanSettingsSchema,
    serverNow: z.string().datetime({ offset: true }),
  })
  .strict();

export const generateStudyPlanBodySchema = z
  .object({
    startDate: z
      .string()
      .date()
      .refine((d) => d >= '2020-01-01' && d <= '2100-12-31', {
        message: 'startDate must be between 2020-01-01 and 2100-12-31',
      })
      .optional(),
  })
  .strict();

export const studyPlanItemIdParamsSchema = z
  .object({
    id: z.string().uuid(),
  })
  .strict();

export const patchStudyPlanItemBodySchema = z
  .object({
    scheduledDate: z
      .string()
      .date()
      .refine((d) => d >= '2020-01-01' && d <= '2100-12-31', {
        message: 'scheduledDate must be between 2020-01-01 and 2100-12-31',
      })
      .optional(),
    targetQuestions: z.number().int().min(0).max(500).optional(),
    taskType: studyPlanTaskTypeSchema.optional(),
    reason: z.string().trim().min(1).max(1000).optional(),
    status: studyPlanItemStatusSchema.optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.scheduledDate !== undefined ||
      value.targetQuestions !== undefined ||
      value.taskType !== undefined ||
      value.reason !== undefined ||
      value.status !== undefined,
    { message: 'At least one field must be provided' },
  );

export const patchStudyPlanItemResponseSchema = z
  .object({
    item: studyPlanItemSchema,
  })
  .strict();

export type StudyPlanTaskType = z.infer<typeof studyPlanTaskTypeSchema>;
export type StudyPlanItemStatus = z.infer<typeof studyPlanItemStatusSchema>;
export type StudyPlanItem = z.infer<typeof studyPlanItemSchema>;
export type StudyPlan = z.infer<typeof studyPlanSchema>;
export type PersistedRecommendation = z.infer<
  typeof persistedRecommendationSchema
>;
export type StudentStudyPlanResponse = z.infer<
  typeof studentStudyPlanResponseSchema
>;
export type GenerateStudyPlanBody = z.infer<typeof generateStudyPlanBodySchema>;
export type StudyPlanItemIdParams = z.infer<typeof studyPlanItemIdParamsSchema>;
export type PatchStudyPlanItemBody = z.infer<
  typeof patchStudyPlanItemBodySchema
>;
export type PatchStudyPlanItemResponse = z.infer<
  typeof patchStudyPlanItemResponseSchema
>;
