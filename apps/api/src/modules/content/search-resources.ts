import { createClient } from '@supabase/supabase-js';
import {
  resourceSummarySchema,
  type ResourceSearchQuery,
  type ResourceSearchResponse,
} from '@vact/contracts';
import type { Database } from '@vact/shared';
import { z } from 'zod';
import type { SupabaseBindings } from '../../infrastructure/preview-examples';

const rowsSchema = z.array(
  z.object({
    id: resourceSummarySchema.shape.id,
    title: resourceSummarySchema.shape.title,
    description: resourceSummarySchema.shape.description,
    resource_type: resourceSummarySchema.shape.resourceType,
    file_type: resourceSummarySchema.shape.fileType,
    file_size: resourceSummarySchema.shape.fileSize,
    created_at: resourceSummarySchema.shape.createdAt,
    bookmarked: resourceSummarySchema.shape.bookmarked,
    total_count: z.number().int().positive(),
  }),
);

export async function searchResources(
  accessToken: string,
  {
    q,
    subjectId,
    topicId,
    type,
    sort,
    page,
    pageSize,
    savedOnly,
  }: ResourceSearchQuery,
  env?: SupabaseBindings,
): Promise<ResourceSearchResponse | null> {
  if (!env?.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) return null;
  const api = createClient<Database>(
    env.SUPABASE_URL,
    env.SUPABASE_PUBLISHABLE_KEY,
    { accessToken: async () => accessToken },
  ).schema('api');

  // Omitted filters fall back to the RPC's null defaults.
  const filters = {
    p_q: q || undefined,
    p_subject_id: subjectId,
    p_topic_id: topicId,
    p_type: type,
    p_sort: sort,
    p_saved_only: savedOnly,
  };
  const result = await api.rpc('search_resources', {
    ...filters,
    p_page: page,
    p_page_size: pageSize,
  });
  if (result.error) return null;
  const rows = rowsSchema.safeParse(result.data);
  if (!rows.success) return null;

  let totalItems = rows.data[0]?.total_count ?? 0;
  if (rows.data.length === 0 && page > 1) {
    // An out-of-range page has no row carrying the window count.
    const first = await api.rpc('search_resources', {
      ...filters,
      p_page: 1,
      p_page_size: 1,
    });
    if (first.error) return null;
    const countRows = rowsSchema.safeParse(first.data);
    if (!countRows.success) return null;
    totalItems = countRows.data[0]?.total_count ?? 0;
  }

  return {
    items: rows.data.map((row) => ({
      id: row.id,
      title: row.title,
      description: row.description,
      resourceType: row.resource_type,
      fileType: row.file_type,
      fileSize: row.file_size,
      createdAt: row.created_at,
      bookmarked: row.bookmarked,
    })),
    page,
    pageSize,
    totalItems,
    totalPages: Math.ceil(totalItems / pageSize),
  };
}
