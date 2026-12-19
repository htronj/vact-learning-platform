import { createClient } from '@supabase/supabase-js';
import {
  lessonProgressResponseSchema,
  type SetLessonProgress,
} from '@vact/contracts';
import type { Database } from '@vact/shared';
import { z } from 'zod';
import type { SupabaseBindings } from '../../infrastructure/preview-examples';

const fields = lessonProgressResponseSchema.shape;
const progressRowsSchema = z.tuple([
  z
    .object({
      lesson_id: fields.lessonId,
      status: fields.status,
      progress_percent: fields.progressPercent,
      completed_at: fields.completedAt,
      updated_at: fields.updatedAt,
    })
    .transform((row) => ({
      lessonId: row.lesson_id,
      status: row.status,
      progressPercent: row.progress_percent,
      completedAt: row.completed_at,
      updatedAt: row.updated_at,
    })),
]);

export async function writeLessonProgress(
  lessonId: string,
  { progressPercent, completed }: SetLessonProgress,
  accessToken: string,
  env?: SupabaseBindings,
) {
  if (!env?.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) {
    return { kind: 'unavailable' } as const;
  }

  const supabase = createClient<Database>(
    env.SUPABASE_URL,
    env.SUPABASE_PUBLISHABLE_KEY,
    { accessToken: async () => accessToken },
  ).schema('api');

  const { data, error } = await supabase.rpc('set_lesson_progress', {
    p_lesson_id: lessonId,
    p_progress_percent: progressPercent,
    p_completed: completed,
  });
  if (error?.code === 'P0002') return { kind: 'missing' } as const;
  if (error) return { kind: 'unavailable' } as const;

  const parsed = progressRowsSchema.safeParse(data);
  return parsed.success
    ? ({ kind: 'ok', data: parsed.data[0] } as const)
    : ({ kind: 'unavailable' } as const);
}
