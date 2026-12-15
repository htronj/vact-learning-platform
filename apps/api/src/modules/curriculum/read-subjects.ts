import { createClient } from '@supabase/supabase-js';
import { subjectSchema, type SubjectsResponse } from '@vact/contracts';
import type { Database } from '@vact/shared';
import { z } from 'zod';
import type { SupabaseBindings } from '../../infrastructure/preview-examples';

export type SubjectsResult =
  { kind: 'ok'; data: SubjectsResponse } | { kind: 'unavailable' };

const subjectRowsSchema = z.array(
  subjectSchema
    .omit({ sortOrder: true })
    .extend({ sort_order: subjectSchema.shape.sortOrder })
    .transform(({ sort_order: sortOrder, ...subject }) => ({
      ...subject,
      sortOrder,
    })),
);

// Reads curriculum subjects through api.subjects using the caller's token so RLS stays enforced.
export async function readSubjects(
  accessToken: string,
  env?: SupabaseBindings,
): Promise<SubjectsResult> {
  if (!env?.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) {
    return { kind: 'unavailable' };
  }

  const supabase = createClient<Database>(
    env.SUPABASE_URL,
    env.SUPABASE_PUBLISHABLE_KEY,
    { accessToken: async () => accessToken },
  );
  const { data, error } = await supabase
    .schema('api')
    .from('subjects')
    .select('id,name,code,sort_order')
    .order('sort_order', { ascending: true })
    .order('id', { ascending: true });

  if (error) return { kind: 'unavailable' };

  const parsed = subjectRowsSchema.safeParse(data);
  if (!parsed.success) return { kind: 'unavailable' };

  const items = parsed.data.sort(
    (left, right) =>
      left.sortOrder - right.sortOrder || left.id.localeCompare(right.id),
  );
  return { kind: 'ok', data: { items } };
}
