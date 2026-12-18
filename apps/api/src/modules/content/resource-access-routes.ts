import { createRoute, OpenAPIHono } from '@hono/zod-openapi';
import {
  problemDetailsSchema,
  resourceAccessResponseSchema,
  resourceIdParamsSchema,
} from '@vact/contracts';
import type { Context } from 'hono';
import type { SupabaseBindings } from '../../infrastructure/preview-examples';
import type { SupabaseJwtBindings } from '../../infrastructure/supabase-jwt';
import { requireBearer } from '../../middleware/require-bearer';
import { getResourceAccess } from './resource-access-store';

type ResourceAccessEnv = {
  Bindings: SupabaseBindings & SupabaseJwtBindings;
  Variables: { requestId: string; userId: string; accessToken: string };
};

const problem = <Status extends 400 | 404 | 503>(
  c: Context<ResourceAccessEnv>,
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

export const resourceAccessRoutes = new OpenAPIHono<ResourceAccessEnv>({
  defaultHook: (result, c) => {
    if (!result.success) {
      return problem(c, 400, 'INVALID_RESOURCE_INPUT', 'Invalid resource id');
    }
  },
});

resourceAccessRoutes.use(
  '/api/v1/resources/:id/access-url',
  async (c, next) => {
    await next();
    c.header('Cache-Control', 'private, no-store');
  },
);

resourceAccessRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/api/v1/resources/{id}/access-url',
    summary: 'Get access to a library resource',
    description:
      'Returns an external link or a signed attachment URL valid for 300 seconds. Responses use Cache-Control: private, no-store.',
    middleware: [requireBearer] as const,
    security: [{ bearerAuth: [] }],
    request: { params: resourceIdParamsSchema },
    responses: {
      200: {
        description: 'Resource URL issued',
        content: {
          'application/json': { schema: resourceAccessResponseSchema },
        },
      },
      400: errorResponse('Invalid resource id'),
      401: errorResponse('Missing or invalid access token'),
      404: errorResponse('No accessible resource exists for this id'),
      503: errorResponse('Resources temporarily unavailable'),
    },
  }),
  async (c) => {
    const { id } = c.req.valid('param');
    const result = await getResourceAccess(id, c.var.accessToken, c.env);
    if (result.kind === 'ok') return c.json(result.access, 200);
    if (result.kind === 'not-found') {
      return problem(c, 404, 'RESOURCE_NOT_FOUND', 'Resource not found');
    }

    console.error('Resource access failed', {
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
