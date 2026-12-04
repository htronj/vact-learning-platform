import { createRoute, OpenAPIHono } from '@hono/zod-openapi';
import { healthResponseSchema } from '@vact/contracts';

const app = new OpenAPIHono<{ Variables: { requestId: string } }>();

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

app.doc('/api/v1/openapi.json', {
  openapi: '3.1.0',
  info: { title: 'V-ACT Learning Platform API', version: '1.0.0' },
});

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
