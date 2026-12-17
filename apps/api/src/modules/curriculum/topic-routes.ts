import { createRoute, OpenAPIHono } from '@hono/zod-openapi';
import {
  problemDetailsSchema,
  topicDetailResponseSchema,
  topicIdParamsSchema,
} from '@vact/contracts';
import type { Context } from 'hono';
import type { SupabaseBindings } from '../../infrastructure/preview-examples';
import type { SupabaseJwtBindings } from '../../infrastructure/supabase-jwt';
import { requireBearer } from '../../middleware/require-bearer';
import { readTopicDetail } from './read-topic-detail';

type TopicEnv = {
  Bindings: SupabaseBindings & SupabaseJwtBindings;
  Variables: { requestId: string; userId: string; accessToken: string };
};

const problem = <Status extends 400 | 404 | 503>(
  c: Context<TopicEnv>,
  status: Status,
  code: string,
  title: string,
) =>
  c.json({ title, status, code, requestId: c.var.requestId }, status, {
    'Content-Type': 'application/problem+json',
    'Cache-Control': 'no-store',
  });

const errorResponse = (description: string) => ({
  description,
  content: { 'application/problem+json': { schema: problemDetailsSchema } },
});

export const topicRoutes = new OpenAPIHono<TopicEnv>({
  defaultHook: (result, c) => {
    if (!result.success) {
      return problem(c, 400, 'INVALID_TOPIC_ID', 'Invalid topic id');
    }
  },
});

topicRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/api/v1/topics/{id}',
    summary: 'Read a published topic with its children and breadcrumb',
    middleware: [requireBearer] as const,
    security: [{ bearerAuth: [] }],
    request: { params: topicIdParamsSchema },
    responses: {
      200: {
        description: 'Topic, ordered child topics and root-first breadcrumb',
        content: { 'application/json': { schema: topicDetailResponseSchema } },
      },
      400: errorResponse('Invalid topic id'),
      401: errorResponse('Missing or invalid access token'),
      404: errorResponse('Topic not found or not visible to the caller'),
      503: errorResponse('Topics temporarily unavailable'),
    },
  }),
  async (c) => {
    c.header('Cache-Control', 'no-store');
    const result = await readTopicDetail(
      c.req.valid('param').id,
      c.var.accessToken,
      c.env,
    );
    if (result.kind === 'ok') return c.json(result.data, 200);
    if (result.kind === 'missing') {
      return problem(c, 404, 'TOPIC_NOT_FOUND', 'Topic not found');
    }
    console.error('Topic lookup failed', {
      code: 'TOPICS_UNAVAILABLE',
      requestId: c.var.requestId,
    });
    return problem(
      c,
      503,
      'TOPICS_UNAVAILABLE',
      'Topics temporarily unavailable',
    );
  },
);
