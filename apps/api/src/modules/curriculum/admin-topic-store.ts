import { createClient, type PostgrestError } from '@supabase/supabase-js';
import {
  topicSchema,
  type AdminTopicsQuery,
  type AdminTopicsResponse,
  type CreateTopic,
  type Topic,
  type UpdateTopic,
} from '@vact/contracts';
import type { Database } from '@vact/shared';
import { z } from 'zod';
import type { SupabaseBindings } from '../../infrastructure/preview-examples';

const topicColumns =
  'id,subject_id,parent_id,name,description,sort_order,status';
const topicRowSchema = topicSchema
  .omit({ subjectId: true, parentId: true, sortOrder: true })
  .extend({
    subject_id: topicSchema.shape.subjectId,
    parent_id: topicSchema.shape.parentId,
    sort_order: topicSchema.shape.sortOrder,
  })
  .transform(
    ({
      subject_id: subjectId,
      parent_id: parentId,
      sort_order: sortOrder,
      ...row
    }) => ({
      ...row,
      subjectId,
      parentId,
      sortOrder,
    }),
  );
const topicRowsSchema = z.array(topicRowSchema);
const deletedTopicSchema = topicSchema.pick({ id: true });

export type TopicFailure =
  'missing' | 'invalid' | 'forbidden' | 'reference' | 'cycle' | 'unavailable';

type TopicResult<T> = { kind: 'ok'; data: T } | { kind: TopicFailure };

function writeFailure(error: PostgrestError): TopicResult<never> {
  if (error.code === '42501') return { kind: 'forbidden' };
  if (error.code === '23503') return { kind: 'reference' };
  if (error.code === '23514') {
    return { kind: error.message === 'TOPIC_CYCLE' ? 'cycle' : 'invalid' };
  }
  return { kind: 'unavailable' };
}

function parseTopic(data: unknown): TopicResult<Topic> {
  if (data === null) return { kind: 'missing' };
  const parsed = topicRowSchema.safeParse(data);
  return parsed.success
    ? { kind: 'ok', data: parsed.data }
    : { kind: 'unavailable' };
}

function topicChanges(input: UpdateTopic) {
  return {
    subject_id: input.subjectId,
    parent_id: input.parentId,
    name: input.name,
    description: input.description,
    sort_order: input.sortOrder,
    status: input.status,
  };
}

export function createAdminTopicStore(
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
    async list({
      subjectId,
      page,
      pageSize,
    }: AdminTopicsQuery): Promise<AdminTopicsResponse | null> {
      const offset = (page - 1) * pageSize;
      const query = supabase
        .from('admin_topics')
        .select(topicColumns, { count: 'exact' })
        .order('sort_order')
        .order('id')
        .range(offset, offset + pageSize - 1);
      if (subjectId) query.eq('subject_id', subjectId);

      const { data, count, error } = await query;
      if (error || count === null) return null;
      const items = topicRowsSchema.safeParse(data);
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

    async read(id: string): Promise<TopicResult<Topic>> {
      const { data, error } = await supabase
        .from('admin_topics')
        .select(topicColumns)
        .eq('id', id)
        .maybeSingle();
      return error ? { kind: 'unavailable' } : parseTopic(data);
    },

    async create(input: CreateTopic): Promise<TopicResult<Topic>> {
      const { data, error } = await supabase
        .from('admin_topics')
        .insert({
          ...topicChanges(input),
          subject_id: input.subjectId,
          name: input.name,
        })
        .select(topicColumns)
        .single();
      return error ? writeFailure(error) : parseTopic(data);
    },

    async update(id: string, input: UpdateTopic): Promise<TopicResult<Topic>> {
      const { data, error } = await supabase
        .from('admin_topics')
        .update(topicChanges(input))
        .eq('id', id)
        .select(topicColumns)
        .maybeSingle();
      return error ? writeFailure(error) : parseTopic(data);
    },

    async remove(id: string): Promise<TopicResult<true>> {
      const { data, error } = await supabase
        .from('admin_topics')
        .delete()
        .eq('id', id)
        .select('id')
        .maybeSingle();
      if (error) return writeFailure(error);
      if (data === null) return { kind: 'missing' };
      return deletedTopicSchema.safeParse(data).success
        ? { kind: 'ok', data: true }
        : { kind: 'unavailable' };
    },
  };
}
