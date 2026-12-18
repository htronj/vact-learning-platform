import { createRoute, OpenAPIHono } from '@hono/zod-openapi';
import {
  problemDetailsSchema,
  resourceCheckResponseSchema,
  resourceFileRejectedProblemSchema,
  resourceIdParamsSchema,
  resourceUploadRequestSchema,
  resourceUploadResponseSchema,
} from '@vact/contracts';
import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { SupabaseBindings } from '../../infrastructure/preview-examples';
import type { SupabaseJwtBindings } from '../../infrastructure/supabase-jwt';
import { requireBearer } from '../../middleware/require-bearer';
import { requireRole } from '../../middleware/require-role';
import { confirmResourceUpload } from './resource-check-store';
import {
  createResourceUploadStore,
  uploadBucket,
  uploadUrlLifetimeSeconds,
} from './resource-upload-store';

type ResourceEnv = {
  Bindings: SupabaseBindings & SupabaseJwtBindings;
  Variables: { requestId: string; userId: string; accessToken: string };
};
type ResourceContext = Context<ResourceEnv>;

const problem = <Status extends 400 | 403 | 404 | 409 | 429 | 503>(
  c: ResourceContext,
  status: Status,
  code: string,
  title: string,
) =>
  c.json({ title, status, code, requestId: c.var.requestId }, status, {
    'Content-Type': 'application/problem+json',
    'Cache-Control': 'no-store',
  });

const invalidInput = (c: ResourceContext) =>
  problem(c, 400, 'INVALID_RESOURCE_INPUT', 'Invalid resource input');

export const resourceRoutes = new OpenAPIHono<ResourceEnv>({
  defaultHook: (result, c) => {
    if (!result.success) return invalidInput(c);
  },
});

resourceRoutes.onError((error, c) => {
  if (error instanceof HTTPException && error.status === 400)
    return invalidInput(c);
  throw error;
});

resourceRoutes.use('/api/v1/admin/resources/:id/confirm', async (c, next) => {
  c.header('Cache-Control', 'no-store');
  await next();
});

const errorResponse = (description: string) => ({
  description,
  content: { 'application/problem+json': { schema: problemDetailsSchema } },
});

resourceRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/api/v1/admin/resources/upload-url',
    summary: 'Start a resource upload and get a signed upload URL',
    description:
      'Records a pending resource and returns a short-lived URL that accepts one file at a server-generated key in the private temporary-uploads bucket. The caller never chooses the path. The file is checked and published in a later step.',
    middleware: [requireBearer, requireRole('Teacher', 'Admin')] as const,
    security: [{ bearerAuth: [] }],
    request: {
      body: {
        required: true,
        content: {
          'application/json': { schema: resourceUploadRequestSchema },
        },
      },
    },
    responses: {
      201: {
        description: 'Upload URL issued',
        content: {
          'application/json': { schema: resourceUploadResponseSchema },
        },
      },
      400: errorResponse('Invalid title, type or size'),
      401: errorResponse('Missing or invalid access token'),
      403: errorResponse('Teacher or administrator role required'),
      429: errorResponse('Too many unfinished uploads (20 per person)'),
      503: errorResponse('Resources or storage temporarily unavailable'),
    },
  }),
  async (c) => {
    const store = createResourceUploadStore(c.var.accessToken, c.env);
    const result = await store?.start(c.req.valid('json'));
    if (result?.kind === 'ok') {
      return c.json(
        {
          resourceId: result.data.resourceId,
          bucket: uploadBucket,
          objectKey: result.data.objectKey,
          uploadUrl: result.data.uploadUrl,
          expiresInSeconds: uploadUrlLifetimeSeconds,
        },
        201,
        { 'Cache-Control': 'no-store' },
      );
    }
    if (result?.kind === 'invalid') return invalidInput(c);
    if (result?.kind === 'limit') {
      return problem(
        c,
        429,
        'RESOURCE_UPLOAD_LIMIT',
        'Too many unfinished uploads',
      );
    }
    if (result?.kind === 'forbidden') {
      return problem(c, 403, 'FORBIDDEN', 'Forbidden');
    }
    console.error('Resource upload failed', {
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

resourceRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/api/v1/admin/resources/{id}/confirm',
    summary: 'Check a pending resource upload',
    middleware: [requireBearer, requireRole('Teacher', 'Admin')] as const,
    security: [{ bearerAuth: [] }],
    request: { params: resourceIdParamsSchema },
    responses: {
      200: {
        description: 'The checked resource is ready',
        content: {
          'application/json': { schema: resourceCheckResponseSchema },
        },
      },
      400: errorResponse('Invalid resource id'),
      401: errorResponse('Missing or invalid access token'),
      403: errorResponse('Teacher or administrator role required'),
      404: errorResponse('No pending resource upload belongs to the caller'),
      409: errorResponse('The temporary file is missing'),
      422: {
        description: 'The temporary file failed validation',
        content: {
          'application/problem+json': {
            schema: resourceFileRejectedProblemSchema,
          },
        },
      },
      503: errorResponse('Resources or storage temporarily unavailable'),
    },
  }),
  async (c) => {
    const { id } = c.req.valid('param');
    const result = await confirmResourceUpload(
      id,
      c.var.userId,
      c.var.accessToken,
      c.env,
    );
    if (result.kind === 'ready') return c.json(result.resource, 200);
    if (result.kind === 'not-found') {
      return problem(
        c,
        404,
        'RESOURCE_NOT_FOUND',
        'Pending resource not found',
      );
    }
    if (result.kind === 'missing-file') {
      return problem(c, 409, 'RESOURCE_FILE_MISSING', 'Temporary file missing');
    }
    if (result.kind === 'rejected') {
      return c.json(
        {
          title: 'Resource file rejected',
          status: 422 as const,
          code: 'RESOURCE_FILE_REJECTED' as const,
          reason: result.reason,
          requestId: c.var.requestId,
        },
        422,
        { 'Content-Type': 'application/problem+json' },
      );
    }
    console.error('Resource check failed', {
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
