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

export const knowledgeMapSubjectSchema = z.object({
  id: z.uuid(),
  name: z.string().min(1),
  code: z.string().min(1),
});

export const knowledgeMapNodeSchema = topicSummarySchema.extend({
  parentId: z.uuid().nullable(),
  description: z.string().nullable(),
  sortOrder: z.number().int().positive(),
  lessonCount: z.number().int().nonnegative(),
  completedCount: z.number().int().nonnegative(),
  percent: z.number().int().min(0).max(100),
});

export const knowledgeMapEdgeSchema = z.object({
  prerequisiteTopicId: z.uuid(),
  topicId: z.uuid(),
});

/** Directed prerequisite graph for one subject with the caller's own progress. */
export const knowledgeMapResponseSchema = z.object({
  subject: knowledgeMapSubjectSchema,
  nodes: z.array(knowledgeMapNodeSchema),
  edges: z.array(knowledgeMapEdgeSchema),
});

export type KnowledgeMapSubject = z.infer<typeof knowledgeMapSubjectSchema>;
export type KnowledgeMapNode = z.infer<typeof knowledgeMapNodeSchema>;
export type KnowledgeMapEdge = z.infer<typeof knowledgeMapEdgeSchema>;
export type KnowledgeMapResponse = z.infer<typeof knowledgeMapResponseSchema>;
