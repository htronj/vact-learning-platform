import { createClient } from '@supabase/supabase-js';
import type { TopicDetailResponse } from '@vact/contracts';
import type { Database } from '@vact/shared';
import { z } from 'zod';
import type { SupabaseBindings } from '../../infrastructure/preview-examples';

export type TopicDetailResult =
  | { kind: 'ok'; data: TopicDetailResponse }
  | { kind: 'missing' }
  | { kind: 'unavailable' };

// A subject's topic tree is small in the pilot; read it once to build children
// and the breadcrumb without one query per ancestor.
const treeLimit = 1000;

const topicRowSchema = z.object({
  id: z.uuid(),
  subject_id: z.uuid(),
  subject_code: z.string().min(1),
  parent_id: z.uuid().nullable(),
  name: z.string().min(1),
  description: z.string().nullable(),
  sort_order: z.number().int().positive(),
});
const treeRowsSchema = z.array(
  topicRowSchema.pick({
    id: true,
    parent_id: true,
    name: true,
    sort_order: true,
  }),
);

type TreeRow = z.infer<typeof treeRowsSchema>[number];

const byOrder = (left: TreeRow, right: TreeRow) =>
  left.sort_order - right.sort_order || left.id.localeCompare(right.id);

/** Root-first ancestors, or null when an ancestor is not visible to the caller. */
export function buildBreadcrumb(
  parentId: string | null,
  rows: readonly TreeRow[],
): { id: string; name: string }[] | null {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const chain: { id: string; name: string }[] = [];
  const seen = new Set<string>();
  for (let id = parentId; id !== null;) {
    const row = byId.get(id);
    if (!row || seen.has(id)) return null;
    seen.add(id);
    chain.unshift({ id: row.id, name: row.name });
    id = row.parent_id;
  }
  return chain;
}

// Reads through api.topics with the caller's token so RLS decides visibility.
export async function readTopicDetail(
  topicId: string,
  accessToken: string,
  env?: SupabaseBindings,
): Promise<TopicDetailResult> {
  if (!env?.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) {
    return { kind: 'unavailable' };
  }
  const supabase = createClient<Database>(
    env.SUPABASE_URL,
    env.SUPABASE_PUBLISHABLE_KEY,
    { accessToken: async () => accessToken },
  ).schema('api');

  const topicReply = await supabase
    .from('topics')
    .select('id,subject_id,subject_code,parent_id,name,description,sort_order')
    .eq('id', topicId)
    .maybeSingle();
  if (topicReply.error) return { kind: 'unavailable' };
  if (topicReply.data === null) return { kind: 'missing' };
  const topic = topicRowSchema.safeParse(topicReply.data);
  if (!topic.success) return { kind: 'unavailable' };

  const treeReply = await supabase
    .from('topics')
    .select('id,parent_id,name,sort_order')
    .eq('subject_id', topic.data.subject_id)
    .order('sort_order')
    .order('id')
    .limit(treeLimit);
  if (treeReply.error) return { kind: 'unavailable' };
  const tree = treeRowsSchema.safeParse(treeReply.data);
  if (!tree.success) return { kind: 'unavailable' };
  // A truncated tree could hide ancestors or children; fail instead of guessing.
  if (tree.data.length >= treeLimit) return { kind: 'unavailable' };

  const breadcrumb = buildBreadcrumb(topic.data.parent_id, tree.data);
  // A topic under a hidden ancestor is treated as not visible.
  if (!breadcrumb) return { kind: 'missing' };

  const children = tree.data
    .filter((row) => row.parent_id === topic.data.id)
    .sort(byOrder)
    .map((row) => ({ id: row.id, name: row.name, sortOrder: row.sort_order }));

  const { data } = topic;
  return {
    kind: 'ok',
    data: {
      topic: {
        id: data.id,
        name: data.name,
        subjectId: data.subject_id,
        subjectCode: data.subject_code,
        parentId: data.parent_id,
        description: data.description,
        sortOrder: data.sort_order,
      },
      children,
      breadcrumb,
    },
  };
}
