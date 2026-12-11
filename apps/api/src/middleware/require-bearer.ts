import { createMiddleware } from 'hono/factory';
import {
  isRejectedToken,
  verifySupabaseToken,
  type SupabaseJwtBindings,
} from '../infrastructure/supabase-jwt';

export const requireBearer = createMiddleware<{
  Bindings: SupabaseJwtBindings;
  Variables: { requestId: string; userId: string; accessToken: string };
}>(async (c, next) => {
  c.header('Cache-Control', 'no-store');
  const token = /^Bearer +([^\s,]+)$/i.exec(
    c.req.header('Authorization') ?? '',
  )?.[1];

  if (token) {
    let userId: string | undefined;
    try {
      userId = await verifySupabaseToken(token, c.env);
    } catch (error) {
      if (!isRejectedToken(error)) {
        return c.json(
          {
            title: 'Authentication unavailable',
            status: 503,
            code: 'AUTH_UNAVAILABLE',
            requestId: c.var.requestId,
          },
          503,
          { 'Content-Type': 'application/problem+json' },
        );
      }
    }
    if (userId) {
      c.set('userId', userId);
      c.set('accessToken', token);
      await next();
      return;
    }
  }

  c.header(
    'WWW-Authenticate',
    token ? 'Bearer error="invalid_token"' : 'Bearer',
  );
  return c.json(
    {
      title: 'Unauthorized',
      status: 401,
      code: 'UNAUTHORIZED',
      requestId: c.var.requestId,
    },
    401,
    { 'Content-Type': 'application/problem+json' },
  );
});
