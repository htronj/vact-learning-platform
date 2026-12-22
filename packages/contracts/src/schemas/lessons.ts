import { z } from 'zod';

// PostgreSQL text cannot hold NUL, so reject it as bad input.
const noNul = (value: string) => !value.includes('\u0000');
const lessonTitle = z.string().trim().min(1).max(300).refine(noNul);
const sortOrder = z.number().int().positive().max(2_147_483_647);

export const lessonStatusSchema = z.enum(['draft', 'published']);

export const lessonSchema = z.object({
  id: z.uuid(),
  topicId: z.uuid(),
  title: lessonTitle,
  content: z.string().nullable(),
  lessonType: z.string().nullable(),
  sortOrder,
  status: lessonStatusSchema,
  createdBy: z.uuid(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});

/** Fields a Teacher or Admin may write; author, status and times are set by the database. */
export const createLessonSchema = z.strictObject({
  topicId: lessonSchema.shape.topicId,
  title: lessonTitle,
  content: z.string().max(200_000).refine(noNul).nullable().optional(),
  lessonType: z
    .string()
    .trim()
    .min(1)
    .max(50)
    .refine(noNul)
    .nullable()
    .optional(),
  sortOrder: sortOrder.optional(),
});

/** PUT replaces every editable field; omitted optional fields reset to their defaults. */
export const updateLessonSchema = createLessonSchema;

export const authoringLessonsQuerySchema = z.object({
  topicId: z.uuid().optional(),
  page: z.coerce.number().int().positive().max(2_147_483_647).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

export const authoringLessonsResponseSchema = z.object({
  items: z.array(lessonSchema),
  page: z.number().int().positive(),
  pageSize: z.number().int().min(1).max(50),
  totalItems: z.number().int().nonnegative(),
  totalPages: z.number().int().nonnegative(),
});

/** New order of some lessons in one topic; they swap the places they hold. */
export const reorderLessonsSchema = z.strictObject({
  lessonIds: z
    .array(z.uuid())
    .min(1)
    .max(50)
    .refine((ids) => new Set(ids).size === ids.length, {
      message: 'Lesson ids must be distinct',
    }),
});

export type Lesson = z.infer<typeof lessonSchema>;
export type ReorderLessons = z.infer<typeof reorderLessonsSchema>;
export type CreateLesson = z.infer<typeof createLessonSchema>;
export type UpdateLesson = z.infer<typeof updateLessonSchema>;
export type AuthoringLessonsQuery = z.infer<typeof authoringLessonsQuerySchema>;
export type AuthoringLessonsResponse = z.infer<
  typeof authoringLessonsResponseSchema
>;

/** What a learner sees: published lessons only, without status or author. */
export const publishedLessonSchema = z.object({
  id: z.uuid(),
  topicId: z.uuid(),
  title: z.string().min(1),
  content: z.string().nullable(),
  lessonType: z.string().nullable(),
  sortOrder,
});

export const publishedLessonSummarySchema = publishedLessonSchema.omit({
  content: true,
});

export const topicLessonsQuerySchema = z.object({
  page: z.coerce.number().int().positive().max(2_147_483_647).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(50),
});

export const topicLessonsResponseSchema = z.object({
  items: z.array(publishedLessonSummarySchema),
  page: z.number().int().positive(),
  pageSize: z.number().int().min(1).max(50),
  totalItems: z.number().int().nonnegative(),
  totalPages: z.number().int().nonnegative(),
});

export type PublishedLesson = z.infer<typeof publishedLessonSchema>;
export type TopicLessonsQuery = z.infer<typeof topicLessonsQuerySchema>;
export type TopicLessonsResponse = z.infer<typeof topicLessonsResponseSchema>;

export const setLessonProgressSchema = z.strictObject({
  progressPercent: z.number().min(0).max(100).multipleOf(0.01),
  completed: z.boolean(),
});

export const lessonProgressResponseSchema = z.object({
  lessonId: z.uuid(),
  status: z.enum(['in_progress', 'completed']),
  progressPercent: z.number(),
  completedAt: z.iso.datetime({ offset: true }).nullable(),
  updatedAt: z.iso.datetime({ offset: true }),
});

export type SetLessonProgress = z.infer<typeof setLessonProgressSchema>;

export const topicProgressSchema = z.object({
  topicId: z.uuid(),
  lessonCount: z.number().int().nonnegative(),
  completedCount: z.number().int().nonnegative(),
  percent: z.number().int().min(0).max(100),
  lessons: z.array(
    lessonProgressResponseSchema.omit({ updatedAt: true }).extend({
      progressPercent: z.number().min(0).max(100),
    }),
  ),
});

export type TopicProgress = z.infer<typeof topicProgressSchema>;
