import { createClient } from '@supabase/supabase-js';
import {
  publishedLessonSchema,
  type PublishedLesson,
  type TopicLessonsQuery,
  type TopicLessonsResponse,
} from '@vact/contracts';
import type { Database } from '@vact/shared';
import { z } from 'zod';
import type { SupabaseBindings } from '../../infrastructure/preview-examples';

const summaryColumns = 'id,topic_id,title,lesson_type,sort_order';
const detailColumns = `${summaryColumns},content`;

const rowSchema = z
  .object({
    id: publishedLessonSchema.shape.id,
    topic_id: publishedLessonSchema.shape.topicId,
    title: publishedLessonSchema.shape.title,
    lesson_type: publishedLessonSchema.shape.lessonType,
    sort_order: publishedLessonSchema.shape.sortOrder,
    content: publishedLessonSchema.shape.content.optional(),
  })
  .transform((row) => ({
    id: row.id,
    topicId: row.topic_id,
    title: row.title,
    lessonType: row.lesson_type,
    sortOrder: row.sort_order,
    ...(row.content === undefined ? {} : { content: row.content }),
  }));

export type ReadResult<T> =
  { kind: 'ok'; data: T } | { kind: 'missing' } | { kind: 'unavailable' };

/**
 * Learner reads through api.lessons with the caller's token. The view and
 * row security return only published lessons under visible topics.
 */
export function createLessonReader(
  accessToken: string,
  env?: SupabaseBindings,
) {
  if (!env?.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) return null;
  const supabase = createClient<Database>(
    env.SUPABASE_URL,
    env.SUPABASE_PUBLISHABLE_KEY,
    { accessToken: async () => accessToken },
  ).schema('api');

  return {
    async topicLessons(
      topicId: string,
      { page, pageSize }: TopicLessonsQuery,
    ): Promise<ReadResult<TopicLessonsResponse>> {
      // The topic must be visible; a hidden or unknown topic is not found.
      const topic = await supabase
        .from('topics')
        .select('id')
        .eq('id', topicId)
        .maybeSingle();
      if (topic.error) return { kind: 'unavailable' };
      if (topic.data === null) return { kind: 'missing' };

      const offset = (page - 1) * pageSize;
      const { data, count, error } = await supabase
        .from('lessons')
        .select(summaryColumns, { count: 'exact' })
        .eq('topic_id', topicId)
        .order('sort_order')
        .order('id')
        .range(offset, offset + pageSize - 1);
      if (error?.code === 'PGRST103') {
        const total = await supabase
          .from('lessons')
          .select('id', { count: 'exact', head: true })
          .eq('topic_id', topicId);
        if (total.error || total.count === null) return { kind: 'unavailable' };
        return {
          kind: 'ok',
          data: {
            items: [],
            page,
            pageSize,
            totalItems: total.count,
            totalPages: Math.ceil(total.count / pageSize),
          },
        };
      }
      if (error || count === null) return { kind: 'unavailable' };
      const items = z.array(rowSchema).safeParse(data);
      if (!items.success) return { kind: 'unavailable' };
      return {
        kind: 'ok',
        data: {
          items: items.data,
          page,
          pageSize,
          totalItems: count,
          totalPages: Math.ceil(count / pageSize),
        },
      };
    },

    async lesson(id: string): Promise<ReadResult<PublishedLesson>> {
      const { data, error } = await supabase
        .from('lessons')
        .select(detailColumns)
        .eq('id', id)
        .maybeSingle();
      if (error) return { kind: 'unavailable' };
      if (data === null) return { kind: 'missing' };
      const parsed = rowSchema.pipe(publishedLessonSchema).safeParse(data);
      return parsed.success
        ? { kind: 'ok', data: parsed.data }
        : { kind: 'unavailable' };
    },
  };
}
