import { createRoute, OpenAPIHono } from '@hono/zod-openapi';
import {
  lessonProgressResponseSchema,
  problemDetailsSchema,
  publishedLessonSchema,
  setLessonProgressSchema,
  topicIdParamsSchema,
  topicLessonsQuerySchema,
  topicLessonsResponseSchema,
  topicProgressSchema,
} from '@vact/contracts';
import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import type { SupabaseBindings } from '../../infrastructure/preview-examples';
import type { SupabaseJwtBindings } from '../../infrastructure/supabase-jwt';
import { requireBearer } from '../../middleware/require-bearer';
import { createLessonReader } from './read-lessons';
import { writeLessonProgress } from './write-lesson-progress';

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
  console.error('Lesson request failed', {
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
const lessonIdParams = z.object({ id: publishedLessonSchema.shape.id });
const invalidRequest = (c: LearnerContext) =>
  problem(c, 400, 'INVALID_LESSON_REQUEST', 'Invalid request');

export const learnerLessonRoutes = new OpenAPIHono<LearnerEnv>({
  defaultHook: (result, c) => {
    if (!result.success) return invalidRequest(c);
  },
});

learnerLessonRoutes.onError((error, c) => {
  if (error instanceof HTTPException && error.status === 400) {
    return invalidRequest(c);
  }
  throw error;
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
    path: '/api/v1/topics/{id}/progress',
    summary:
      'Read the caller’s progress on published lessons in a visible topic',
    middleware: [requireBearer] as const,
    security,
    request: { params: topicIdParamsSchema },
    responses: {
      200: {
        description: 'Topic progress and saved lesson progress',
        content: { 'application/json': { schema: topicProgressSchema } },
      },
      404: errorResponse('Topic not found or not visible to the caller'),
      ...commonErrors,
    },
  }),
  async (c) => {
    const reader = createLessonReader(c.var.accessToken, c.env);
    const result = await reader?.topicProgress(c.req.valid('param').id);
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
    request: { params: lessonIdParams },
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

learnerLessonRoutes.openapi(
  createRoute({
    method: 'put',
    path: '/api/v1/lessons/{id}/progress',
    summary: 'Set the caller’s progress on a visible lesson',
    middleware: [requireBearer] as const,
    security,
    request: {
      params: lessonIdParams,
      body: {
        required: true,
        content: { 'application/json': { schema: setLessonProgressSchema } },
      },
    },
    responses: {
      200: {
        description: 'Saved lesson progress',
        content: {
          'application/json': { schema: lessonProgressResponseSchema },
        },
      },
      404: errorResponse('Lesson not found or not visible to the caller'),
      ...commonErrors,
    },
  }),
  async (c) => {
    const result = await writeLessonProgress(
      c.req.valid('param').id,
      c.req.valid('json'),
      c.var.accessToken,
      c.env,
    );
    if (result.kind === 'ok') return c.json(result.data, 200, noStore);
    if (result.kind === 'missing') {
      return problem(c, 404, 'LESSON_NOT_FOUND', 'Lesson not found');
    }
    return unavailable(c);
  },
);
