import { createClient } from '@supabase/supabase-js';
import {
  topicImportanceResponseSchema,
  type TopicImportanceResponse,
} from '@vact/contracts';
import type { Database } from '@vact/shared';
import { z } from 'zod';
import type { SupabaseBindings } from '../../infrastructure/preview-examples';

const rpcResultSchema = z.strictObject({
  topic_id: z.uuid(),
  importance_score: z.union([z.number(), z.string()]).transform((v, ctx) => {
    if (typeof v === 'string' && v.trim() === '') {
      ctx.addIssue({ code: 'custom', message: 'Expected finite number' });
      return z.NEVER;
    }
    const num = typeof v === 'number' ? v : Number(v);
    if (!Number.isFinite(num) || num < 0 || num > 100) {
      ctx.addIssue({ code: 'custom', message: 'Expected number in [0, 100]' });
      return z.NEVER;
    }
    return num;
  }),
});

export type SetTopicImportanceOutcome =
  | { readonly ok: true; readonly data: TopicImportanceResponse }
  | {
      readonly ok: false;
      readonly kind: 'invalid' | 'forbidden' | 'missing' | 'unavailable';
    };

export async function setTopicImportance(
  topicId: string,
  importanceScore: number,
  accessToken: string,
  env?: SupabaseBindings,
): Promise<SetTopicImportanceOutcome> {
  if (!env?.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) {
    return { ok: false, kind: 'unavailable' };
  }

  const supabase = createClient<Database>(
    env.SUPABASE_URL,
    env.SUPABASE_PUBLISHABLE_KEY,
    { accessToken: async () => accessToken },
  ).schema('api');

  const { data, error } = await supabase.rpc('set_topic_importance', {
    p_topic_id: topicId,
    p_importance_score: importanceScore,
  });

  if (error) {
    if (error.code === '42501') return { ok: false, kind: 'forbidden' };
    if (error.code === '22023') return { ok: false, kind: 'invalid' };
    if (error.code === 'P0002') return { ok: false, kind: 'missing' };
    return { ok: false, kind: 'unavailable' };
  }

  const parsed = rpcResultSchema.safeParse(data);
  if (!parsed.success) return { ok: false, kind: 'unavailable' };

  const validated = topicImportanceResponseSchema.safeParse({
    topicId: parsed.data.topic_id,
    importanceScore: parsed.data.importance_score,
  });
  if (!validated.success) return { ok: false, kind: 'unavailable' };

  return { ok: true, data: validated.data };
}
