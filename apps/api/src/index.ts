import { createRoute, OpenAPIHono } from '@hono/zod-openapi';
import { swaggerUI } from '@hono/swagger-ui';
import {
  adminAccessResponseSchema,
  authSessionResponseSchema,
  healthResponseSchema,
  previewExamplesResponseSchema,
  problemDetailsSchema,
} from '@vact/contracts';
import {
  readPreviewExamples,
  type SupabaseBindings,
} from './infrastructure/preview-examples';
import type { SupabaseJwtBindings } from './infrastructure/supabase-jwt';
import { requireBearer } from './middleware/require-bearer';
import { requireRole } from './middleware/require-role';

const app = new OpenAPIHono<{
  Bindings: SupabaseBindings &
    SupabaseJwtBindings & {
      API_DOCS_ENABLED?: string;
    };
  Variables: { requestId: string; userId: string; accessToken: string };
}>();

app.use('*', async (c, next) => {
  const requestId = crypto.randomUUID();
  c.set('requestId', requestId);
  c.header('X-Request-Id', requestId);
  await next();
  console.info('API request completed', {
    requestId,
    method: c.req.method,
    status: c.res.status,
  });
});

app.openapi(
  createRoute({
    method: 'get',
    path: '/api/v1/health',
    responses: {
      200: {
        description: 'API is ready',
        content: { 'application/json': { schema: healthResponseSchema } },
      },
    },
  }),
  (c) => c.json({ status: 'ok' as const, time: new Date().toISOString() }, 200),
);

app.get('/api/health', (c) => c.json({ status: 'ok' }));

app.openAPIRegistry.registerComponent('securitySchemes', 'bearerAuth', {
  type: 'http',
  scheme: 'bearer',
  bearerFormat: 'JWT',
});
app.openapi(
  createRoute({
    method: 'get',
    path: '/api/v1/auth/session',
    summary: 'Verify the caller session',
    middleware: [requireBearer] as const,
    security: [{ bearerAuth: [] }],
    responses: {
      200: {
        description: 'Verified user identity',
        content: { 'application/json': { schema: authSessionResponseSchema } },
      },
      401: {
        description: 'Missing or invalid access token',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      503: {
        description: 'Authentication temporarily unavailable',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
    },
  }),
  (c) => c.json({ userId: c.var.userId }, 200),
);

app.openapi(
  createRoute({
    method: 'get',
    path: '/api/v1/admin/access',
    summary: 'Verify administrator access',
    middleware: [requireBearer, requireRole('Admin')] as const,
    security: [{ bearerAuth: [] }],
    responses: {
      200: {
        description: 'Administrator role confirmed',
        content: { 'application/json': { schema: adminAccessResponseSchema } },
      },
      401: {
        description: 'Missing or invalid access token',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      403: {
        description: 'Administrator role required',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      503: {
        description: 'Authentication or authorization temporarily unavailable',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
    },
  }),
  (c) => c.json({ allowed: true as const }, 200),
);

app.openapi(
  createRoute({
    method: 'get',
    path: '/api/v1/preview/examples',
    summary: 'Read synthetic examples from Supabase',
    responses: {
      200: {
        description: 'Synthetic preview examples',
        content: {
          'application/json': { schema: previewExamplesResponseSchema },
        },
      },
      500: {
        description: 'Unable to load the examples',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
    },
  }),
  async (c) => {
    c.header('Cache-Control', 'no-store');
    return c.json(await readPreviewExamples(c.env), 200);
  },
);

app.doc('/api/v1/openapi.json', {
  openapi: '3.1.0',
  info: { title: 'V-ACT Learning Platform API', version: '1.0.0' },
});

app.use('/api/v1/docs', async (c, next) => {
  if (c.env?.API_DOCS_ENABLED !== 'true') {
    return c.notFound();
  }
  await next();
});
app.get('/api/v1/docs', swaggerUI({ url: '/api/v1/openapi.json' }));

app.notFound((c) =>
  c.json(
    {
      title: 'Route not found',
      status: 404,
      code: 'NOT_FOUND',
      requestId: c.var.requestId,
    },
    404,
    { 'Content-Type': 'application/problem+json' },
  ),
);

app.onError((_error, c) => {
  console.error('Unhandled API error', { requestId: c.var.requestId });
  return c.json(
    {
      title: 'Internal server error',
      status: 500,
      code: 'INTERNAL_ERROR',
      requestId: c.var.requestId,
    },
    500,
    { 'Content-Type': 'application/problem+json' },
  );
});

export default app;
