import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import {
  adminTopicsQuerySchema,
  adminTopicsResponseSchema,
  createTopicSchema,
  problemDetailsSchema,
  topicSchema,
  updateTopicSchema,
} from '@vact/contracts';
import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { SupabaseBindings } from '../../infrastructure/preview-examples';
import type { SupabaseJwtBindings } from '../../infrastructure/supabase-jwt';
import { requireBearer } from '../../middleware/require-bearer';
import { requireRole } from '../../middleware/require-role';
import { createAdminTopicStore, type TopicFailure } from './admin-topic-store';

type TopicEnv = {
  Bindings: SupabaseBindings & SupabaseJwtBindings;
  Variables: { requestId: string; userId: string; accessToken: string };
};
type TopicContext = Context<TopicEnv>;

const problem = <Status extends 400 | 403 | 404 | 409 | 503>(
  c: TopicContext,
  status: Status,
  code: string,
  title: string,
) =>
  c.json({ title, status, code, requestId: c.var.requestId }, status, {
    'Content-Type': 'application/problem+json',
  });

const invalidTopic = (c: TopicContext) =>
  problem(c, 400, 'INVALID_TOPIC_INPUT', 'Invalid topic input');

const unavailable = (c: TopicContext) =>
  problem(c, 503, 'TOPICS_UNAVAILABLE', 'Topics temporarily unavailable');

const missingTopic = (c: TopicContext) =>
  problem(c, 404, 'TOPIC_NOT_FOUND', 'Topic not found');

function writeProblem(c: TopicContext, kind: TopicFailure | undefined) {
  switch (kind) {
    case 'missing':
      return missingTopic(c);
    case 'invalid':
      return invalidTopic(c);
    case 'forbidden':
      return problem(c, 403, 'FORBIDDEN', 'Administrator role required');
    case 'reference':
      return problem(
        c,
        409,
        'TOPIC_REFERENCE_CONFLICT',
        'Topic references conflict',
      );
    case 'cycle':
      return problem(c, 409, 'TOPIC_CYCLE', 'Topic hierarchy must be acyclic');
    default:
      return unavailable(c);
  }
}

export const adminTopicRoutes = new OpenAPIHono<TopicEnv>({
  defaultHook: (result, c) => {
    if (!result.success) return invalidTopic(c);
  },
});

adminTopicRoutes.onError((error, c) => {
  if (error instanceof HTTPException && error.status === 400)
    return invalidTopic(c);
  throw error;
});

const topicPath = '/api/v1/admin/topics';
const topicItemPath = '/api/v1/admin/topics/{id}';
const adminOnly: [typeof requireBearer, ReturnType<typeof requireRole>] = [
  requireBearer,
  requireRole('Admin'),
];
const security = [{ bearerAuth: [] }];
const idParams = z.object({ id: topicSchema.shape.id });
const errorResponse = (description: string) => ({
  description,
  content: { 'application/problem+json': { schema: problemDetailsSchema } },
});
const commonErrors = {
  400: errorResponse('Invalid topic input'),
  401: errorResponse('Missing or invalid access token'),
  403: errorResponse('Administrator role required'),
  503: errorResponse(
    'Authentication, authorization or topics temporarily unavailable',
  ),
};
const notFound = errorResponse('Topic not found');
const writeErrors = {
  ...commonErrors,
  404: notFound,
  409: errorResponse('Topic hierarchy or references conflict'),
};
const topicResponse = (description: string) => ({
  description,
  content: { 'application/json': { schema: topicSchema } },
});

adminTopicRoutes.openapi(
  createRoute({
    method: 'get',
    path: topicPath,
    summary: 'List curriculum topics for administrators',
    middleware: adminOnly,
    security,
    request: { query: adminTopicsQuerySchema },
    responses: {
      200: {
        description: 'Page of topics ordered by sortOrder and id',
        content: { 'application/json': { schema: adminTopicsResponseSchema } },
      },
      ...commonErrors,
    },
  }),
  async (c) => {
    const store = createAdminTopicStore(c.var.accessToken, c.env);
    const result = await store?.list(c.req.valid('query'));
    return result ? c.json(result, 200) : unavailable(c);
  },
);

adminTopicRoutes.openapi(
  createRoute({
    method: 'get',
    path: topicItemPath,
    summary: 'Read one curriculum topic for administrators',
    middleware: adminOnly,
    security,
    request: { params: idParams },
    responses: { 200: topicResponse('Topic'), 404: notFound, ...commonErrors },
  }),
  async (c) => {
    const store = createAdminTopicStore(c.var.accessToken, c.env);
    const result = await store?.read(c.req.valid('param').id);
    if (result?.kind === 'ok') return c.json(result.data, 200);
    return result?.kind === 'missing' ? missingTopic(c) : unavailable(c);
  },
);

adminTopicRoutes.openapi(
  createRoute({
    method: 'post',
    path: topicPath,
    summary: 'Create a curriculum topic',
    middleware: adminOnly,
    security,
    request: {
      body: {
        required: true,
        content: { 'application/json': { schema: createTopicSchema } },
      },
    },
    responses: { 201: topicResponse('Topic created'), ...writeErrors },
  }),
  async (c) => {
    const store = createAdminTopicStore(c.var.accessToken, c.env);
    const result = await store?.create(c.req.valid('json'));
    return result?.kind === 'ok'
      ? c.json(result.data, 201)
      : writeProblem(c, result?.kind);
  },
);

adminTopicRoutes.openapi(
  createRoute({
    method: 'patch',
    path: topicItemPath,
    summary: 'Update a curriculum topic',
    middleware: adminOnly,
    security,
    request: {
      params: idParams,
      body: {
        required: true,
        content: { 'application/json': { schema: updateTopicSchema } },
      },
    },
    responses: { 200: topicResponse('Topic updated'), ...writeErrors },
  }),
  async (c) => {
    const store = createAdminTopicStore(c.var.accessToken, c.env);
    const result = await store?.update(
      c.req.valid('param').id,
      c.req.valid('json'),
    );
    return result?.kind === 'ok'
      ? c.json(result.data, 200)
      : writeProblem(c, result?.kind);
  },
);

adminTopicRoutes.openapi(
  createRoute({
    method: 'delete',
    path: topicItemPath,
    summary: 'Delete a topic that is not referenced',
    middleware: adminOnly,
    security,
    request: { params: idParams },
    responses: { 204: { description: 'Topic deleted' }, ...writeErrors },
  }),
  async (c) => {
    const store = createAdminTopicStore(c.var.accessToken, c.env);
    const result = await store?.remove(c.req.valid('param').id);
    return result?.kind === 'ok'
      ? c.body(null, 204)
      : writeProblem(c, result?.kind);
  },
);
