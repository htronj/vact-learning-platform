import { createClient } from '@supabase/supabase-js';
import {
  subjectTopicSchema,
  type SubjectTopicsResponse,
} from '@vact/contracts';
import type { Database } from '@vact/shared';
import { z } from 'zod';
import type { SupabaseBindings } from '../../infrastructure/preview-examples';

export type SubjectTopicsResult =
  | { kind: 'ok'; data: SubjectTopicsResponse }
  | { kind: 'missing' }
  | { kind: 'unavailable' };

// Same bound as the topic detail read: the pilot tree is small.
const treeLimit = 1000;

const rowsSchema = z.array(
  z
    .object({
      id: subjectTopicSchema.shape.id,
      name: subjectTopicSchema.shape.name,
      parent_id: subjectTopicSchema.shape.parentId,
      sort_order: subjectTopicSchema.shape.sortOrder,
    })
    .transform(({ parent_id: parentId, sort_order: sortOrder, ...row }) => ({
      ...row,
      parentId,
      sortOrder,
    })),
);

/** Visible topics of one subject through api.topics with the caller's token. */
export async function readSubjectTopics(
  subjectId: string,
  accessToken: string,
  env?: SupabaseBindings,
): Promise<SubjectTopicsResult> {
  if (!env?.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) {
    return { kind: 'unavailable' };
  }
  const supabase = createClient<Database>(
    env.SUPABASE_URL,
    env.SUPABASE_PUBLISHABLE_KEY,
    { accessToken: async () => accessToken },
  ).schema('api');

  const subject = await supabase
    .from('subjects')
    .select('id')
    .eq('id', subjectId)
    .maybeSingle();
  if (subject.error) return { kind: 'unavailable' };
  if (subject.data === null) return { kind: 'missing' };

  const { data, error } = await supabase
    .from('topics')
    .select('id,name,parent_id,sort_order')
    .eq('subject_id', subjectId)
    .order('sort_order')
    .order('id')
    .limit(treeLimit);
  if (error) return { kind: 'unavailable' };
  const parsed = rowsSchema.safeParse(data);
  // A truncated tree would drop branches; fail instead of guessing.
  if (!parsed.success || parsed.data.length >= treeLimit) {
    return { kind: 'unavailable' };
  }
  return { kind: 'ok', data: { items: parsed.data } };
}
