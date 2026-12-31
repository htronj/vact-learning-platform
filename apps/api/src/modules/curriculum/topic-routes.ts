import { createRoute, OpenAPIHono } from '@hono/zod-openapi';
import {
  knowledgeMapResponseSchema,
  problemDetailsSchema,
  setTopicImportanceBodySchema,
  subjectTopicsResponseSchema,
  topicDetailResponseSchema,
  topicIdParamsSchema,
  topicImportanceResponseSchema,
} from '@vact/contracts';
import type { Context } from 'hono';
import type { SupabaseBindings } from '../../infrastructure/preview-examples';
import type { SupabaseJwtBindings } from '../../infrastructure/supabase-jwt';
import { requireBearer } from '../../middleware/require-bearer';
import { requireRole } from '../../middleware/require-role';
import { readKnowledgeMap } from './read-knowledge-map';
import { readSubjectTopics } from './read-subject-topics';
import { readTopicDetail } from './read-topic-detail';
import { setTopicImportance } from './set-topic-importance';

type TopicEnv = {
  Bindings: SupabaseBindings & SupabaseJwtBindings;
  Variables: { requestId: string; userId: string; accessToken: string };
};

const problem = <Status extends 400 | 403 | 404 | 503>(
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

topicRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/api/v1/subjects/{id}/topics',
    summary: 'List the visible topics of a subject',
    description:
      'Flat list ordered by sortOrder and id; parentId rebuilds the tree.',
    middleware: [requireBearer] as const,
    security: [{ bearerAuth: [] }],
    request: { params: topicIdParamsSchema },
    responses: {
      200: {
        description: 'Visible topics of the subject',
        content: {
          'application/json': { schema: subjectTopicsResponseSchema },
        },
      },
      400: errorResponse('Invalid subject id'),
      401: errorResponse('Missing or invalid access token'),
      404: errorResponse('Subject not found or not visible to the caller'),
      503: errorResponse('Topics temporarily unavailable'),
    },
  }),
  async (c) => {
    c.header('Cache-Control', 'no-store');
    const result = await readSubjectTopics(
      c.req.valid('param').id,
      c.var.accessToken,
      c.env,
    );
    if (result.kind === 'ok') return c.json(result.data, 200);
    if (result.kind === 'missing') {
      return problem(c, 404, 'SUBJECT_NOT_FOUND', 'Subject not found');
    }
    console.error('Subject topics lookup failed', {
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
  (result, c) => {
    if (!result.success) {
      return problem(c, 400, 'INVALID_SUBJECT_ID', 'Invalid subject id');
    }
  },
);

topicRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/api/v1/subjects/{id}/knowledge-map',
    summary: 'Read a subject knowledge map with caller-scoped progress',
    description:
      'Returns visible topic nodes, directed prerequisite edges (from foundation to target), and the caller lesson completion progress.',
    middleware: [requireBearer] as const,
    security: [{ bearerAuth: [] }],
    request: { params: topicIdParamsSchema },
    responses: {
      200: {
        description: 'Knowledge map nodes, edges and caller progress',
        content: {
          'application/json': { schema: knowledgeMapResponseSchema },
        },
      },
      400: errorResponse('Invalid subject id'),
      401: errorResponse('Missing or invalid access token'),
      404: errorResponse('Subject not found or not visible to the caller'),
      503: errorResponse('Knowledge map temporarily unavailable'),
    },
  }),
  async (c) => {
    c.header('Cache-Control', 'no-store');
    const result = await readKnowledgeMap(
      c.req.valid('param').id,
      c.var.accessToken,
      c.env,
    );
    if (result.kind === 'ok') return c.json(result.data, 200);
    if (result.kind === 'missing') {
      return problem(c, 404, 'SUBJECT_NOT_FOUND', 'Subject not found');
    }
    console.error('Knowledge map lookup failed', {
      code: 'KNOWLEDGE_MAP_UNAVAILABLE',
      requestId: c.var.requestId,
    });
    return problem(
      c,
      503,
      'KNOWLEDGE_MAP_UNAVAILABLE',
      'Knowledge map temporarily unavailable',
    );
  },
  (result, c) => {
    if (!result.success) {
      return problem(c, 400, 'INVALID_SUBJECT_ID', 'Invalid subject id');
    }
  },
);

topicRoutes.openapi(
  createRoute({
    method: 'patch',
    path: '/api/v1/topics/{id}/importance',
    summary: 'Update a topic importance score (Teacher or Admin only)',
    middleware: [requireBearer, requireRole('Teacher', 'Admin')] as const,
    security: [{ bearerAuth: [] }],
    request: {
      params: topicIdParamsSchema,
      body: {
        required: true,
        content: {
          'application/json': { schema: setTopicImportanceBodySchema },
        },
      },
    },
    responses: {
      200: {
        description: 'Updated topic importance score',
        content: {
          'application/json': { schema: topicImportanceResponseSchema },
        },
      },
      400: errorResponse('Invalid topic id or importance score'),
      401: errorResponse('Missing or invalid access token'),
      403: errorResponse('Teacher or administrator role required'),
      404: errorResponse('Topic not found'),
      503: errorResponse('Topics temporarily unavailable'),
    },
  }),
  async (c) => {
    c.header('Cache-Control', 'no-store');
    const { id } = c.req.valid('param');
    const { importanceScore } = c.req.valid('json');
    const outcome = await setTopicImportance(
      id,
      importanceScore,
      c.var.accessToken,
      c.env,
    );
    if (outcome.ok) return c.json(outcome.data, 200);
    if (outcome.kind === 'invalid') {
      return problem(
        c,
        400,
        'INVALID_TOPIC_IMPORTANCE',
        'Invalid importance score',
      );
    }
    if (outcome.kind === 'forbidden') {
      return problem(
        c,
        403,
        'FORBIDDEN',
        'Teacher or administrator role required',
      );
    }
    if (outcome.kind === 'missing') {
      return problem(c, 404, 'TOPIC_NOT_FOUND', 'Topic not found');
    }
    console.error('Topic importance update failed', {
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
  (result, c) => {
    if (!result.success) {
      return problem(
        c,
        400,
        'INVALID_TOPIC_IMPORTANCE',
        'Invalid topic id or importance score',
      );
    }
  },
);
