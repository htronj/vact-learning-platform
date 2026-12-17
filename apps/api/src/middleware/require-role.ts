import { createClient } from '@supabase/supabase-js';
import { createMiddleware } from 'hono/factory';
import type { Database } from '@vact/shared';
import type { SupabaseBindings } from '../infrastructure/preview-examples';

type RoleName = 'Student' | 'Teacher' | 'Admin';

/** Allows the request when the caller holds any of the given roles. */
export function requireRole(...roles: [RoleName, ...RoleName[]]) {
  return createMiddleware<{
    Bindings: SupabaseBindings;
    Variables: { requestId: string; userId: string; accessToken: string };
  }>(async (c, next) => {
    const { userId, accessToken, requestId } = c.var;
    if (!userId || !accessToken) {
      c.header('WWW-Authenticate', 'Bearer');
      c.header('Cache-Control', 'no-store');
      return c.json(
        { title: 'Unauthorized', status: 401, code: 'UNAUTHORIZED', requestId },
        401,
        { 'Content-Type': 'application/problem+json' },
      );
    }

    const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = c.env ?? {};
    if (SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY) {
      const supabase = createClient<Database>(
        SUPABASE_URL,
        SUPABASE_PUBLISHABLE_KEY,
        {
          accessToken: async () => accessToken,
        },
      );
      let denied = true;
      for (const role of roles) {
        const { data, error } = await supabase
          .schema('api')
          .rpc('has_current_role', {
            role_name: role,
          });
        if (!error && data === true) {
          await next();
          return;
        }
        if (error || data !== false) {
          denied = false;
          break;
        }
      }
      if (denied) {
        return c.json(
          { title: 'Forbidden', status: 403, code: 'FORBIDDEN', requestId },
          403,
          { 'Content-Type': 'application/problem+json' },
        );
      }
    }

    return c.json(
      {
        title: 'Authorization unavailable',
        status: 503,
        code: 'AUTHORIZATION_UNAVAILABLE',
        requestId,
      },
      503,
      { 'Content-Type': 'application/problem+json' },
    );
  });
}
