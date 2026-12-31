import { z } from 'zod';

const topicName = z.string().trim().min(1);
const sortOrder = z.number().int().positive().max(2_147_483_647);
const topicStatus = z.string().trim().min(1).nullable();

export const topicSchema = z.object({
  id: z.uuid(),
  subjectId: z.uuid(),
  parentId: z.uuid().nullable(),
  name: topicName,
  description: z.string().nullable(),
  sortOrder,
  status: topicStatus,
});

export const createTopicSchema = z.strictObject({
  subjectId: topicSchema.shape.subjectId,
  parentId: topicSchema.shape.parentId.optional(),
  name: topicName,
  description: topicSchema.shape.description.optional(),
  sortOrder: sortOrder.optional(),
  status: topicStatus.optional(),
});

export const updateTopicSchema = createTopicSchema
  .partial()
  .refine(
    (changes) => Object.keys(changes).length > 0,
    'Provide a field to update',
  );

export const adminTopicsQuerySchema = z.object({
  subjectId: z.uuid().optional(),
  page: z.coerce.number().int().positive().max(2_147_483_647).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

export const adminTopicsResponseSchema = z.object({
  items: z.array(topicSchema),
  page: z.number().int().positive(),
  pageSize: z.number().int().min(1).max(50),
  totalItems: z.number().int().nonnegative(),
  totalPages: z.number().int().nonnegative(),
});

export const setTopicImportanceBodySchema = z.strictObject({
  importanceScore: z.number().finite().min(0).max(100),
});

export const topicImportanceResponseSchema = z.strictObject({
  topicId: z.uuid(),
  importanceScore: z.number().finite().min(0).max(100),
});

export type Topic = z.infer<typeof topicSchema>;
export type CreateTopic = z.infer<typeof createTopicSchema>;
export type UpdateTopic = z.infer<typeof updateTopicSchema>;
export type AdminTopicsQuery = z.infer<typeof adminTopicsQuerySchema>;
export type AdminTopicsResponse = z.infer<typeof adminTopicsResponseSchema>;
export type SetTopicImportanceBody = z.infer<
  typeof setTopicImportanceBodySchema
>;
export type TopicImportanceResponse = z.infer<
  typeof topicImportanceResponseSchema
>;
