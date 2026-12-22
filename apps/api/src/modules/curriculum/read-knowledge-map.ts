import { createClient } from '@supabase/supabase-js';
import {
  knowledgeMapEdgeSchema,
  knowledgeMapNodeSchema,
  knowledgeMapSubjectSchema,
  type KnowledgeMapResponse,
} from '@vact/contracts';
import type { Database } from '@vact/shared';
import { z } from 'zod';
import type { SupabaseBindings } from '../../infrastructure/preview-examples';

export type KnowledgeMapResult =
  | { kind: 'ok'; data: KnowledgeMapResponse }
  | { kind: 'missing' }
  | { kind: 'unavailable' };

// Pilot graphs fit within PostgREST's default 1000-row cap; count='exact'
// catches any truncation so the map never returns partial edges or progress.
const queryRowLimit = 1000;

const subjectRowSchema = knowledgeMapSubjectSchema;

const topicRowsSchema = z.array(
  z.object({
    id: knowledgeMapNodeSchema.shape.id,
    name: knowledgeMapNodeSchema.shape.name,
    parent_id: knowledgeMapNodeSchema.shape.parentId,
    description: knowledgeMapNodeSchema.shape.description,
    sort_order: knowledgeMapNodeSchema.shape.sortOrder,
  }),
);

const edgeRowsSchema = z.array(
  z
    .object({
      prerequisite_topic_id: knowledgeMapEdgeSchema.shape.prerequisiteTopicId,
      topic_id: knowledgeMapEdgeSchema.shape.topicId,
    })
    .transform(({ prerequisite_topic_id: prerequisiteTopicId, topic_id: topicId }) => ({
      prerequisiteTopicId,
      topicId,
    })),
);

const lessonRowsSchema = z.array(
  z.object({
    id: z.uuid(),
    topic_id: z.uuid(),
  }),
);

const progressRowsSchema = z.array(
  z.object({
    lesson_id: z.uuid(),
    topic_id: z.uuid(),
    status: z.enum(['in_progress', 'completed']),
  }),
);

/**
 * Reads a subject's visible topics, prerequisite edges and the caller's own
 * per-topic lesson completion progress through api views using the caller JWT.
 */
export async function readKnowledgeMap(
  subjectId: string,
  accessToken: string,
  env?: SupabaseBindings,
): Promise<KnowledgeMapResult> {
  if (!env?.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) {
    return { kind: 'unavailable' };
  }
  const supabase = createClient<Database>(
    env.SUPABASE_URL,
    env.SUPABASE_PUBLISHABLE_KEY,
    { accessToken: async () => accessToken },
  ).schema('api');

  const subjectReply = await supabase
    .from('subjects')
    .select('id,name,code')
    .eq('id', subjectId)
    .maybeSingle();
  if (subjectReply.error) return { kind: 'unavailable' };
  if (subjectReply.data === null) return { kind: 'missing' };
  const subject = subjectRowSchema.safeParse(subjectReply.data);
  if (!subject.success) return { kind: 'unavailable' };

  const [topicsReply, edgesReply] = await Promise.all([
    supabase
      .from('topics')
      .select('id,name,parent_id,description,sort_order', { count: 'exact' })
      .eq('subject_id', subjectId)
      .order('sort_order')
      .order('id')
      .limit(queryRowLimit),
    supabase
      .from('topic_prerequisites')
      .select('prerequisite_topic_id,topic_id', { count: 'exact' })
      .eq('subject_id', subjectId)
      .eq('prerequisite_subject_id', subjectId)
      .order('prerequisite_topic_id')
      .order('topic_id')
      .limit(queryRowLimit),
  ]);
  if (topicsReply.error || edgesReply.error) return { kind: 'unavailable' };

  const topics = topicRowsSchema.safeParse(topicsReply.data);
  const rawEdges = edgeRowsSchema.safeParse(edgesReply.data);
  if (
    !topics.success ||
    !rawEdges.success ||
    topicsReply.count === null ||
    edgesReply.count === null ||
    topics.data.length < topicsReply.count ||
    rawEdges.data.length < edgesReply.count ||
    topics.data.length >= queryRowLimit ||
    rawEdges.data.length >= queryRowLimit
  ) {
    return { kind: 'unavailable' };
  }

  if (topics.data.length === 0) {
    return {
      kind: 'ok',
      data: { subject: subject.data, nodes: [], edges: [] },
    };
  }

  const topicIds = topics.data.map((topic) => topic.id);
  const visibleTopicIds = new Set(topicIds);

  const [lessonsReply, progressReply] = await Promise.all([
    supabase
      .from('lessons')
      .select('id,topic_id', { count: 'exact' })
      .in('topic_id', topicIds)
      .limit(queryRowLimit),
    supabase
      .from('lesson_progress')
      .select('lesson_id,topic_id,status', { count: 'exact' })
      .in('topic_id', topicIds)
      .limit(queryRowLimit),
  ]);
  if (lessonsReply.error || progressReply.error) return { kind: 'unavailable' };

  const lessons = lessonRowsSchema.safeParse(lessonsReply.data);
  const progress = progressRowsSchema.safeParse(progressReply.data);
  if (
    !lessons.success ||
    !progress.success ||
    lessonsReply.count === null ||
    progressReply.count === null ||
    lessons.data.length < lessonsReply.count ||
    progress.data.length < progressReply.count ||
    lessons.data.length >= queryRowLimit ||
    progress.data.length >= queryRowLimit
  ) {
    return { kind: 'unavailable' };
  }

  const lessonsByTopic = new Map<string, Set<string>>();
  for (const lesson of lessons.data) {
    let bucket = lessonsByTopic.get(lesson.topic_id);
    if (!bucket) {
      bucket = new Set();
      lessonsByTopic.set(lesson.topic_id, bucket);
    }
    bucket.add(lesson.id);
  }

  const completedByTopic = new Map<string, Set<string>>();
  for (const row of progress.data) {
    if (row.status !== 'completed') continue;
    const topicLessons = lessonsByTopic.get(row.topic_id);
    if (!topicLessons?.has(row.lesson_id)) continue;
    let bucket = completedByTopic.get(row.topic_id);
    if (!bucket) {
      bucket = new Set();
      completedByTopic.set(row.topic_id, bucket);
    }
    bucket.add(row.lesson_id);
  }

  const nodes = topics.data.map((topic) => {
    const lessonCount = lessonsByTopic.get(topic.id)?.size ?? 0;
    const completedCount = completedByTopic.get(topic.id)?.size ?? 0;
    return {
      id: topic.id,
      name: topic.name,
      parentId: topic.parent_id,
      description: topic.description,
      sortOrder: topic.sort_order,
      lessonCount,
      completedCount,
      percent: lessonCount ? Math.round((completedCount * 100) / lessonCount) : 0,
    };
  });

  const edges = rawEdges.data.filter(
    (edge) =>
      edge.prerequisiteTopicId !== edge.topicId &&
      visibleTopicIds.has(edge.prerequisiteTopicId) &&
      visibleTopicIds.has(edge.topicId),
  );

  return {
    kind: 'ok',
    data: {
      subject: subject.data,
      nodes,
      edges,
    },
  };
}
