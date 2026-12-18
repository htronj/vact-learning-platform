import { createRoute, OpenAPIHono } from '@hono/zod-openapi';
import {
  problemDetailsSchema,
  publishedLessonSchema,
  topicIdParamsSchema,
  topicLessonsQuerySchema,
  topicLessonsResponseSchema,
} from '@vact/contracts';
import type { Context } from 'hono';
import { z } from 'zod';
import type { SupabaseBindings } from '../../infrastructure/preview-examples';
import type { SupabaseJwtBindings } from '../../infrastructure/supabase-jwt';
import { requireBearer } from '../../middleware/require-bearer';
import { createLessonReader } from './read-lessons';

type LearnerEnv = {
  Bindings: SupabaseBindings & SupabaseJwtBindings;
  Variables: { requestId: string; userId: string; accessToken: string };
};
type LearnerContext = Context<LearnerEnv>;

const problem = <Status extends 400 | 404 | 503>(
  c: LearnerContext,
  status: Status,
  code: string,
  title: string,
) =>
  c.json({ title, status, code, requestId: c.var.requestId }, status, {
    'Content-Type': 'application/problem+json',
    'Cache-Control': 'no-store',
  });

function unavailable(c: LearnerContext) {
  console.error('Lesson read failed', {
    code: 'LESSONS_UNAVAILABLE',
    requestId: c.var.requestId,
  });
  return problem(
    c,
    503,
    'LESSONS_UNAVAILABLE',
    'Lessons temporarily unavailable',
  );
}

const errorResponse = (description: string) => ({
  description,
  content: { 'application/problem+json': { schema: problemDetailsSchema } },
});
const commonErrors = {
  400: errorResponse('Invalid request'),
  401: errorResponse('Missing or invalid access token'),
  503: errorResponse('Lessons temporarily unavailable'),
};
const security = [{ bearerAuth: [] }];
const noStore = { 'Cache-Control': 'no-store' };

export const learnerLessonRoutes = new OpenAPIHono<LearnerEnv>({
  defaultHook: (result, c) => {
    if (!result.success) {
      return problem(c, 400, 'INVALID_LESSON_REQUEST', 'Invalid request');
    }
  },
});

learnerLessonRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/api/v1/topics/{id}/lessons',
    summary: 'List published lessons of a visible topic',
    middleware: [requireBearer] as const,
    security,
    request: { params: topicIdParamsSchema, query: topicLessonsQuerySchema },
    responses: {
      200: {
        description: 'Published lessons ordered by sortOrder and id',
        content: { 'application/json': { schema: topicLessonsResponseSchema } },
      },
      404: errorResponse('Topic not found or not visible to the caller'),
      ...commonErrors,
    },
  }),
  async (c) => {
    const reader = createLessonReader(c.var.accessToken, c.env);
    const result = await reader?.topicLessons(
      c.req.valid('param').id,
      c.req.valid('query'),
    );
    if (result?.kind === 'ok') return c.json(result.data, 200, noStore);
    if (result?.kind === 'missing') {
      return problem(c, 404, 'TOPIC_NOT_FOUND', 'Topic not found');
    }
    return unavailable(c);
  },
);

learnerLessonRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/api/v1/lessons/{id}',
    summary: 'Read a published lesson',
    description:
      'Drafts and lessons under hidden topics answer 404 for every role.',
    middleware: [requireBearer] as const,
    security,
    request: { params: z.object({ id: publishedLessonSchema.shape.id }) },
    responses: {
      200: {
        description: 'Published lesson',
        content: { 'application/json': { schema: publishedLessonSchema } },
      },
      404: errorResponse('Lesson not found or not published'),
      ...commonErrors,
    },
  }),
  async (c) => {
    const reader = createLessonReader(c.var.accessToken, c.env);
    const result = await reader?.lesson(c.req.valid('param').id);
    if (result?.kind === 'ok') return c.json(result.data, 200, noStore);
    if (result?.kind === 'missing') {
      return problem(c, 404, 'LESSON_NOT_FOUND', 'Lesson not found');
    }
    return unavailable(c);
  },
);
