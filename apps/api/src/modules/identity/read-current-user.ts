import { createClient } from '@supabase/supabase-js';
import {
  currentUserResponseSchema,
  roleNameSchema,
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
    // Unknown role names are not part of the public contract.
    roles: data.roles.filter((role) => roleNameSchema.safeParse(role).success),
  });
  return parsed.success
    ? { kind: 'found', user: parsed.data }
    : { kind: 'unavailable' };
}
