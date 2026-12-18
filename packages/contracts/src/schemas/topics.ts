import { z } from 'zod';

const topicSummarySchema = z.object({
  id: z.uuid(),
  name: z.string().min(1),
});

export const topicDetailSchema = topicSummarySchema.extend({
  subjectId: z.uuid(),
  subjectCode: z.string().min(1),
  parentId: z.uuid().nullable(),
  description: z.string().nullable(),
  sortOrder: z.number().int().positive(),
});

export const topicDetailResponseSchema = z.object({
  topic: topicDetailSchema,
  children: z.array(
    topicSummarySchema.extend({ sortOrder: z.number().int().positive() }),
  ),
  breadcrumb: z.array(topicSummarySchema),
});

export const topicIdParamsSchema = z.object({ id: z.uuid() });

export type TopicDetail = z.infer<typeof topicDetailSchema>;
export type TopicDetailResponse = z.infer<typeof topicDetailResponseSchema>;

export const subjectTopicSchema = topicSummarySchema.extend({
  parentId: z.uuid().nullable(),
  sortOrder: z.number().int().positive(),
});

/** Flat list of the topics a caller can see in one subject, tree order by parentId. */
export const subjectTopicsResponseSchema = z.object({
  items: z.array(subjectTopicSchema),
});

export type SubjectTopic = z.infer<typeof subjectTopicSchema>;
export type SubjectTopicsResponse = z.infer<typeof subjectTopicsResponseSchema>;
