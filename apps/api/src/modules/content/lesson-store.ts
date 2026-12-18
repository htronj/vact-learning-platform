import { createClient, type PostgrestError } from '@supabase/supabase-js';
import {
  lessonSchema,
  type AuthoringLessonsQuery,
  type AuthoringLessonsResponse,
  type CreateLesson,
  type Lesson,
} from '@vact/contracts';
import type { Database } from '@vact/shared';
import { z } from 'zod';
import type { SupabaseBindings } from '../../infrastructure/preview-examples';

const lessonColumns =
  'id,topic_id,title,content,lesson_type,sort_order,status,created_by,created_at,updated_at';

const lessonRowSchema = z
  .object({
    id: lessonSchema.shape.id,
    topic_id: lessonSchema.shape.topicId,
    title: lessonSchema.shape.title,
    content: lessonSchema.shape.content,
    lesson_type: lessonSchema.shape.lessonType,
    sort_order: lessonSchema.shape.sortOrder,
    status: lessonSchema.shape.status,
    created_by: lessonSchema.shape.createdBy,
    created_at: lessonSchema.shape.createdAt,
    updated_at: lessonSchema.shape.updatedAt,
  })
  .transform((row): Lesson => ({
    id: row.id,
    topicId: row.topic_id,
    title: row.title,
    content: row.content,
    lessonType: row.lesson_type,
    sortOrder: row.sort_order,
    status: row.status,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
const lessonRowsSchema = z.array(lessonRowSchema);

export type LessonFailure =
  'missing' | 'invalid' | 'reference' | 'published' | 'empty' | 'unavailable';

type LessonResult<T> = { kind: 'ok'; data: T } | { kind: LessonFailure };

function writeFailure(error: PostgrestError): LessonResult<never> {
  // For an authorized caller the only row check that can fail on write is the
  // topic rule, so a hidden topic answers like a missing one.
  if (error.code === '42501') return { kind: 'reference' };
  if (error.code === '23503') {
    return error.message.includes('lessons_topic_id_fkey')
      ? { kind: 'reference' }
      : { kind: 'unavailable' };
  }
  if (
    error.code === '23514' &&
    error.message.includes('lessons_published_has_content')
  ) {
    return { kind: 'empty' };
  }
  if (error.code === '23514' || error.code === '23502') {
    return { kind: 'invalid' };
  }
  return { kind: 'unavailable' };
}

function parseLesson(data: unknown): LessonResult<Lesson> {
  if (data === null) return { kind: 'missing' };
  const parsed = lessonRowSchema.safeParse(data);
  return parsed.success
    ? { kind: 'ok', data: parsed.data }
    : { kind: 'unavailable' };
}

/** Every editable column; PUT resets omitted optional fields to their defaults. */
function lessonFields(input: CreateLesson) {
  return {
    topic_id: input.topicId,
    title: input.title,
    content: input.content ?? null,
    lesson_type: input.lessonType ?? null,
    sort_order: input.sortOrder ?? 1,
  };
}

/**
 * Lesson authoring through api.authoring_lessons with the caller's token.
 * Row-level security decides which lessons the caller can see and change.
 */
export function createLessonStore(accessToken: string, env?: SupabaseBindings) {
  if (!env?.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) return null;

  const supabase = createClient<Database>(
    env.SUPABASE_URL,
    env.SUPABASE_PUBLISHABLE_KEY,
    { accessToken: async () => accessToken },
  ).schema('api');

  const readRow = async (id: string): Promise<LessonResult<Lesson>> => {
    const { data, error } = await supabase
      .from('authoring_lessons')
      .select(lessonColumns)
      .eq('id', id)
      .maybeSingle();
    return error ? { kind: 'unavailable' } : parseLesson(data);
  };

  return {
    async list({
      topicId,
      page,
      pageSize,
    }: AuthoringLessonsQuery): Promise<AuthoringLessonsResponse | null> {
      const offset = (page - 1) * pageSize;
      let query = supabase
        .from('authoring_lessons')
        .select(lessonColumns, { count: 'exact' });
      if (topicId) query = query.eq('topic_id', topicId);

      const { data, count, error } = await query
        .order('topic_id')
        .order('sort_order')
        .order('id')
        .range(offset, offset + pageSize - 1);
      // PostgREST answers 416 for a page past the end; report it as empty.
      if (error?.code === 'PGRST103') {
        let head = supabase
          .from('authoring_lessons')
          .select('id', { count: 'exact', head: true });
        if (topicId) head = head.eq('topic_id', topicId);
        const total = await head;
        if (total.error || total.count === null) return null;
        return {
          items: [],
          page,
          pageSize,
          totalItems: total.count,
          totalPages: Math.ceil(total.count / pageSize),
        };
      }
      if (error || count === null) return null;
      const items = lessonRowsSchema.safeParse(data);
      return items.success
        ? {
            items: items.data,
            page,
            pageSize,
            totalItems: count,
            totalPages: Math.ceil(count / pageSize),
          }
        : null;
    },

    read: readRow,

    async create(input: CreateLesson): Promise<LessonResult<Lesson>> {
      const { data, error } = await supabase
        .from('authoring_lessons')
        .insert(lessonFields(input))
        .select(lessonColumns)
        .single();
      return error ? writeFailure(error) : parseLesson(data);
    },

    async replace(
      id: string,
      input: CreateLesson,
    ): Promise<LessonResult<Lesson>> {
      const { data, error } = await supabase
        .from('authoring_lessons')
        .update(lessonFields(input))
        .eq('id', id)
        .select(lessonColumns)
        .maybeSingle();
      return error ? writeFailure(error) : parseLesson(data);
    },

    /** Publishes or unpublishes; repeating the same status is a no-op. */
    async setStatus(
      id: string,
      status: Lesson['status'],
    ): Promise<LessonResult<Lesson>> {
      const { data, error } = await supabase
        .from('authoring_lessons')
        .update({ status })
        .eq('id', id)
        .select(lessonColumns)
        .maybeSingle();
      return error ? writeFailure(error) : parseLesson(data);
    },

    /**
     * Moves the listed lessons of one topic into the given order in a single
     * transaction. Unknown, foreign or wrong-topic ids change nothing.
     */
    async reorder(
      topicId: string,
      lessonIds: string[],
    ): Promise<LessonResult<true>> {
      const { error } = await supabase.rpc('reorder_lessons', {
        p_topic_id: topicId,
        p_lesson_ids: lessonIds,
      });
      if (!error) return { kind: 'ok', data: true };
      // 42501: the topic is hidden from a Teacher; answer like a missing lesson.
      if (error.code === 'P0002' || error.code === '42501') {
        return { kind: 'missing' };
      }
      if (error.code === '22023') return { kind: 'invalid' };
      return { kind: 'unavailable' };
    },

    async remove(id: string): Promise<LessonResult<true>> {
      const { data, error } = await supabase
        .from('authoring_lessons')
        .delete()
        .eq('id', id)
        .select('id')
        .maybeSingle();
      if (error) return writeFailure(error);
      if (data !== null) return { kind: 'ok', data: true };
      // Nothing deleted: either not visible to the caller or published.
      const current = await readRow(id);
      if (current.kind === 'ok') {
        return current.data.status === 'published'
          ? { kind: 'published' }
          : { kind: 'unavailable' };
      }
      return { kind: current.kind };
    },
  };
}
