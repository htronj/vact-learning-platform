import { createRoute, OpenAPIHono } from '@hono/zod-openapi';
import {
  problemDetailsSchema,
  resourceAccessQuerySchema,
  resourceAccessResponseSchema,
  resourceIdParamsSchema,
} from '@vact/contracts';
import type { Context } from 'hono';
import type { SupabaseBindings } from '../../infrastructure/preview-examples';
import type { SupabaseJwtBindings } from '../../infrastructure/supabase-jwt';
import { requireBearer } from '../../middleware/require-bearer';
import {
  getResourceAccess,
  setResourceBookmark,
} from './resource-access-store';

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
      if (result.target === 'query') {
        return problem(
          c,
          400,
          'INVALID_RESOURCE_QUERY',
          'Invalid resource query',
        );
      }
      return problem(c, 400, 'INVALID_RESOURCE_INPUT', 'Invalid resource id');
    }
  },
});

for (const action of ['access-url', 'bookmark']) {
  resourceAccessRoutes.use(
    `/api/v1/resources/:id/${action}`,
    async (c, next) => {
      await next();
      c.header('Cache-Control', 'private, no-store');
    },
  );
}

resourceAccessRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/api/v1/resources/{id}/access-url',
    summary: 'Get access to a library resource',
    description:
      'Returns an external link or a signed URL valid for 300 seconds. The preview purpose is available for stored PDFs. Responses use Cache-Control: private, no-store.',
    middleware: [requireBearer] as const,
    security: [{ bearerAuth: [] }],
    request: {
      params: resourceIdParamsSchema,
      query: resourceAccessQuerySchema,
    },
    responses: {
      200: {
        description: 'Resource URL issued',
        content: {
          'application/json': { schema: resourceAccessResponseSchema },
        },
      },
      400: errorResponse('Invalid resource id or query'),
      401: errorResponse('Missing or invalid access token'),
      404: errorResponse('No accessible resource exists for this id'),
      503: errorResponse('Resources temporarily unavailable'),
    },
  }),
  async (c) => {
    const { id } = c.req.valid('param');
    const { purpose } = c.req.valid('query');
    const result = await getResourceAccess(
      id,
      c.var.accessToken,
      purpose,
      c.env,
    );
    if (result.kind === 'ok') return c.json(result.access, 200);
    if (result.kind === 'invalid-purpose') {
      return problem(
        c,
        400,
        'INVALID_RESOURCE_QUERY',
        'Preview requires a PDF file',
      );
    }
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

for (const method of ['put', 'delete'] as const) {
  resourceAccessRoutes.openapi(
    createRoute({
      method,
      path: '/api/v1/resources/{id}/bookmark',
      summary:
        method === 'put'
          ? 'Save a library resource'
          : 'Unsave a library resource',
      middleware: [requireBearer] as const,
      security: [{ bearerAuth: [] }],
      request: { params: resourceIdParamsSchema },
      responses: {
        204: { description: 'Bookmark state updated' },
        400: errorResponse('Invalid resource id'),
        401: errorResponse('Missing or invalid access token'),
        404: errorResponse('No readable resource exists for this id'),
        503: errorResponse('Resources temporarily unavailable'),
      },
    }),
    async (c) => {
      const { id } = c.req.valid('param');
      const result = await setResourceBookmark(
        id,
        method === 'put',
        c.var.accessToken,
        c.env,
      );
      if (result === 'ok') return c.body(null, 204);
      if (result === 'not-found') {
        return problem(c, 404, 'RESOURCE_NOT_FOUND', 'Resource not found');
      }

      console.error('Resource bookmark failed', {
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
}
