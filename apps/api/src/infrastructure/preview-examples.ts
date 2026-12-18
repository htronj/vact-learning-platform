import { createClient } from '@supabase/supabase-js';
import { previewExamplesResponseSchema } from '@vact/contracts';

export type SupabaseBindings = {
  SUPABASE_URL?: string;
  SUPABASE_SECRET_KEY?: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
};

export async function readPreviewExamples(env?: SupabaseBindings) {
  if (!env?.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) {
    throw new Error('Supabase preview bindings are missing');
  }

  const supabase = createClient(
    env.SUPABASE_URL,
    env.SUPABASE_PUBLISHABLE_KEY,
    {
      auth: {
        autoRefreshToken: false,
        detectSessionInUrl: false,
        persistSession: false,
      },
    },
  );
  const { data, error } = await supabase
    .schema('api')
    .from('preview_examples')
    .select('id,title')
    .order('id')
    .limit(10);

  if (error) {
    throw new Error('Unable to read preview examples');
  }

  return previewExamplesResponseSchema.parse({ items: data });
}
