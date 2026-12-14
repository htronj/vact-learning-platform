import { createClient } from '@supabase/supabase-js';
import {
  currentUserResponseSchema,
  type CurrentUserResponse,
} from '@vact/contracts';
import type { Database } from '@vact/shared';
import type { SupabaseBindings } from '../../infrastructure/preview-examples';

export type CurrentUserResult =
  | { kind: 'found'; user: CurrentUserResponse }
  | { kind: 'missing' }
  | { kind: 'unavailable' };

// Reads the caller's own profile with their token, so PostgreSQL RLS stays the boundary.
export async function readCurrentUser(
  userId: string,
  accessToken: string,
  env?: SupabaseBindings,
): Promise<CurrentUserResult> {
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
    .rpc('get_current_profile')
    .maybeSingle();

  if (error) return { kind: 'unavailable' };
  if (!data) return { kind: 'missing' };

  const parsed = currentUserResponseSchema.safeParse({
    userId: data.user_id,
    fullName: data.full_name,
    roles: data.roles,
  });
  // The profile must belong to the verified JWT subject.
  return parsed.success && parsed.data.userId === userId
    ? { kind: 'found', user: parsed.data }
    : { kind: 'unavailable' };
}
