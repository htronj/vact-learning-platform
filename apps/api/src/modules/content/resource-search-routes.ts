import { createRoute, OpenAPIHono } from '@hono/zod-openapi';
import {
  problemDetailsSchema,
  resourceSearchQuerySchema,
  resourceSearchResponseSchema,
} from '@vact/contracts';
import type { Context } from 'hono';
import type { SupabaseBindings } from '../../infrastructure/preview-examples';
import type { SupabaseJwtBindings } from '../../infrastructure/supabase-jwt';
import { requireBearer } from '../../middleware/require-bearer';
import { searchResources } from './search-resources';

type ResourceSearchEnv = {
  Bindings: SupabaseBindings & SupabaseJwtBindings;
  Variables: { requestId: string; userId: string; accessToken: string };
};

const problem = <Status extends 400 | 503>(
  c: Context<ResourceSearchEnv>,
  status: Status,
  code: string,
  title: string,
) =>
  c.json({ title, status, code, requestId: c.var.requestId }, status, {
    'Content-Type': 'application/problem+json',
  });

const errorResponse = (description: string) => ({
  description,
  content: { 'application/problem+json': { schema: problemDetailsSchema } },
});

export const resourceSearchRoutes = new OpenAPIHono<ResourceSearchEnv>({
  defaultHook: (result, c) => {
    if (!result.success) {
      return problem(
        c,
        400,
        'INVALID_RESOURCE_QUERY',
        'Invalid resource query',
      );
    }
  },
});

resourceSearchRoutes.use('/api/v1/resources', async (c, next) => {
  await next();
  c.header('Cache-Control', 'private, no-store');
});

resourceSearchRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/api/v1/resources',
    summary: 'Search published library resources',
    description:
      'Matches Vietnamese text with or without diacritics. Results default to relevance when searching and newest otherwise.',
    middleware: [requireBearer] as const,
    security: [{ bearerAuth: [] }],
    request: { query: resourceSearchQuerySchema },
    responses: {
      200: {
        description: 'Page of learner-visible resource metadata',
        content: {
          'application/json': { schema: resourceSearchResponseSchema },
        },
      },
      400: errorResponse('Invalid resource query'),
      401: errorResponse('Missing or invalid access token'),
      503: errorResponse('Resources temporarily unavailable'),
    },
  }),
  async (c) => {
    const result = await searchResources(
      c.var.accessToken,
      c.req.valid('query'),
      c.env,
    );
    if (result) return c.json(result, 200);

    console.error('Resource search failed', {
      code: 'RESOURCES_UNAVAILABLE',
      requestId: c.var.requestId,
    });
    return problem(
      c,
      503,
      'RESOURCES_UNAVAILABLE',
      'Resources temporarily unavailable',
    );
  },
);
