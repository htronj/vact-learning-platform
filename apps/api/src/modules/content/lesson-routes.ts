import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import {
  authoringLessonsQuerySchema,
  authoringLessonsResponseSchema,
  createLessonSchema,
  lessonSchema,
  problemDetailsSchema,
  reorderLessonsSchema,
  updateLessonSchema,
} from '@vact/contracts';
import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { SupabaseBindings } from '../../infrastructure/preview-examples';
import type { SupabaseJwtBindings } from '../../infrastructure/supabase-jwt';
import { requireBearer } from '../../middleware/require-bearer';
import { requireRole } from '../../middleware/require-role';
import { createLessonStore, type LessonFailure } from './lesson-store';

type LessonEnv = {
  Bindings: SupabaseBindings & SupabaseJwtBindings;
  Variables: { requestId: string; userId: string; accessToken: string };
};
type LessonContext = Context<LessonEnv>;

const problem = <Status extends 400 | 403 | 404 | 409 | 503>(
  c: LessonContext,
  status: Status,
  code: string,
  title: string,
) =>
  c.json({ title, status, code, requestId: c.var.requestId }, status, {
    'Content-Type': 'application/problem+json',
    'Cache-Control': 'no-store',
  });

const invalidLesson = (c: LessonContext) =>
  problem(c, 400, 'INVALID_LESSON_INPUT', 'Invalid lesson input');
const missingLesson = (c: LessonContext) =>
  problem(c, 404, 'LESSON_NOT_FOUND', 'Lesson not found');

function unavailable(c: LessonContext) {
  console.error('Lesson authoring failed', {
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

function writeProblem(c: LessonContext, kind: LessonFailure | undefined) {
  switch (kind) {
    case 'missing':
      return missingLesson(c);
    case 'invalid':
      return invalidLesson(c);
    case 'reference':
      return problem(
        c,
        409,
        'LESSON_TOPIC_CONFLICT',
        'Topic does not exist or is not available',
      );
    case 'empty':
      return problem(
        c,
        409,
        'LESSON_EMPTY',
        'A published lesson needs content',
      );
    case 'published':
      return problem(
        c,
        409,
        'LESSON_PUBLISHED',
        'Published lessons cannot be deleted',
      );
    default:
      return unavailable(c);
  }
}

export const lessonRoutes = new OpenAPIHono<LessonEnv>({
  defaultHook: (result, c) => {
    if (!result.success) return invalidLesson(c);
  },
});

lessonRoutes.onError((error, c) => {
  if (error instanceof HTTPException && error.status === 400)
    return invalidLesson(c);
  throw error;
});

const lessonsPath = '/api/v1/admin/lessons';
const lessonItemPath = '/api/v1/admin/lessons/{id}';
const authors: [typeof requireBearer, ReturnType<typeof requireRole>] = [
  requireBearer,
  requireRole('Teacher', 'Admin'),
];
const security = [{ bearerAuth: [] }];
const idParams = z.object({ id: lessonSchema.shape.id });
const errorResponse = (description: string) => ({
  description,
  content: { 'application/problem+json': { schema: problemDetailsSchema } },
});
const commonErrors = {
  400: errorResponse('Invalid lesson input'),
  401: errorResponse('Missing or invalid access token'),
  403: errorResponse('Teacher or administrator role required'),
  503: errorResponse(
    'Authentication, authorization or lessons temporarily unavailable',
  ),
};
const notFound = errorResponse('Lesson not found or not managed by the caller');
const writeErrors = {
  ...commonErrors,
  404: notFound,
  409: errorResponse(
    'Topic missing or not available to the caller, lesson already published (delete), or published lesson without content',
  ),
};
const lessonResponse = (description: string) => ({
  description,
  content: { 'application/json': { schema: lessonSchema } },
});
const noStore = { 'Cache-Control': 'no-store' };

lessonRoutes.openapi(
  createRoute({
    method: 'get',
    path: lessonsPath,
    summary: 'List lessons the caller manages',
    description:
      'A Teacher sees the lessons they created; an Admin sees every lesson.',
    middleware: authors,
    security,
    request: { query: authoringLessonsQuerySchema },
    responses: {
      200: {
        description: 'Page of lessons ordered by topic, sortOrder and id',
        content: {
          'application/json': { schema: authoringLessonsResponseSchema },
        },
      },
      ...commonErrors,
    },
  }),
  async (c) => {
    const store = createLessonStore(c.var.accessToken, c.env);
    const result = await store?.list(c.req.valid('query'));
    return result ? c.json(result, 200, noStore) : unavailable(c);
  },
);

lessonRoutes.openapi(
  createRoute({
    method: 'get',
    path: lessonItemPath,
    summary: 'Read one lesson the caller manages',
    middleware: authors,
    security,
    request: { params: idParams },
    responses: {
      200: lessonResponse('Lesson'),
      404: notFound,
      ...commonErrors,
    },
  }),
  async (c) => {
    const store = createLessonStore(c.var.accessToken, c.env);
    const result = await store?.read(c.req.valid('param').id);
    if (result?.kind === 'ok') return c.json(result.data, 200, noStore);
    return result?.kind === 'missing' ? missingLesson(c) : unavailable(c);
  },
);

lessonRoutes.openapi(
  createRoute({
    method: 'post',
    path: lessonsPath,
    summary: 'Create a draft lesson authored by the caller',
    middleware: authors,
    security,
    request: {
      body: {
        required: true,
        content: { 'application/json': { schema: createLessonSchema } },
      },
    },
    responses: { 201: lessonResponse('Draft lesson created'), ...writeErrors },
  }),
  async (c) => {
    const store = createLessonStore(c.var.accessToken, c.env);
    const result = await store?.create(c.req.valid('json'));
    return result?.kind === 'ok'
      ? c.json(result.data, 201, noStore)
      : writeProblem(c, result?.kind);
  },
);

lessonRoutes.openapi(
  createRoute({
    method: 'put',
    path: lessonItemPath,
    summary: 'Replace the editable fields of a lesson',
    description:
      'Status, author and timestamps are not editable here. Omitted optional fields are reset.',
    middleware: authors,
    security,
    request: {
      params: idParams,
      body: {
        required: true,
        content: { 'application/json': { schema: updateLessonSchema } },
      },
    },
    responses: { 200: lessonResponse('Lesson updated'), ...writeErrors },
  }),
  async (c) => {
    const store = createLessonStore(c.var.accessToken, c.env);
    const result = await store?.replace(
      c.req.valid('param').id,
      c.req.valid('json'),
    );
    return result?.kind === 'ok'
      ? c.json(result.data, 200, noStore)
      : writeProblem(c, result?.kind);
  },
);

lessonRoutes.openapi(
  createRoute({
    method: 'delete',
    path: lessonItemPath,
    summary: 'Delete a draft lesson',
    middleware: authors,
    security,
    request: { params: idParams },
    responses: { 204: { description: 'Lesson deleted' }, ...writeErrors },
  }),
  async (c) => {
    const store = createLessonStore(c.var.accessToken, c.env);
    const result = await store?.remove(c.req.valid('param').id);
    return result?.kind === 'ok'
      ? c.body(null, 204, noStore)
      : writeProblem(c, result?.kind);
  },
);

lessonRoutes.openapi(
  createRoute({
    method: 'put',
    path: '/api/v1/admin/topics/{topicId}/lesson-order',
    summary: 'Reorder lessons inside a topic',
    description:
      'The listed lessons take the places they already hold, in the given order, in one transaction. A Teacher may list only their own lessons; lessons not listed keep their places.',
    middleware: authors,
    security,
    request: {
      params: z.object({ topicId: lessonSchema.shape.topicId }),
      body: {
        required: true,
        content: { 'application/json': { schema: reorderLessonsSchema } },
      },
    },
    responses: {
      204: { description: 'Order saved' },
      ...commonErrors,
      404: errorResponse(
        'A listed lesson is not in the topic or not managed by the caller',
      ),
    },
  }),
  async (c) => {
    const store = createLessonStore(c.var.accessToken, c.env);
    const result = await store?.reorder(
      c.req.valid('param').topicId,
      c.req.valid('json').lessonIds,
    );
    return result?.kind === 'ok'
      ? c.body(null, 204, noStore)
      : writeProblem(c, result?.kind);
  },
);

for (const [action, status, summary] of [
  ['publish', 'published', 'Publish a lesson to learners'],
  ['unpublish', 'draft', 'Return a published lesson to draft'],
] as const) {
  lessonRoutes.openapi(
    createRoute({
      method: 'post',
      path: `${lessonItemPath}/${action}`,
      summary,
      description:
        'Idempotent. A Teacher may change only their own lessons under visible topics; an Admin any lesson. Publishing needs non-blank content.',
      middleware: authors,
      security,
      request: { params: idParams },
      responses: { 200: lessonResponse('Lesson status'), ...writeErrors },
    }),
    async (c) => {
      const store = createLessonStore(c.var.accessToken, c.env);
      const result = await store?.setStatus(c.req.valid('param').id, status);
      return result?.kind === 'ok'
        ? c.json(result.data, 200, noStore)
        : writeProblem(c, result?.kind);
    },
  );
}
