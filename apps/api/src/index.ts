import { createRoute, OpenAPIHono } from '@hono/zod-openapi';
import { swaggerUI } from '@hono/swagger-ui';
import {
  adminAccessResponseSchema,
  authSessionResponseSchema,
  currentUserResponseSchema,
  healthResponseSchema,
  previewExamplesResponseSchema,
  problemDetailsSchema,
  subjectsResponseSchema,
} from '@vact/contracts';
import {
  readPreviewExamples,
  type SupabaseBindings,
} from './infrastructure/preview-examples';
import type { SupabaseJwtBindings } from './infrastructure/supabase-jwt';
import { requireBearer } from './middleware/require-bearer';
import { requireRole } from './middleware/require-role';
import { attemptRoutes } from './modules/assessment/attempt-routes';
import { dashboardRoutes } from './modules/analytics/dashboard-routes';
import { studyPlanRoutes } from './modules/recommendation/study-plan-routes';
import { mistakesRoutes } from './modules/revision/mistakes-routes';
import { examRoutes } from './modules/assessment/exam-routes';
import { adminTopicRoutes } from './modules/curriculum/admin-topic-routes';
import { lessonRoutes } from './modules/content/lesson-routes';
import { learnerLessonRoutes } from './modules/content/learner-lesson-routes';
import { resourceAccessRoutes } from './modules/content/resource-access-routes';
import { resourceRoutes } from './modules/content/resource-routes';
import { resourceSearchRoutes } from './modules/content/resource-search-routes';
import { topicRoutes } from './modules/curriculum/topic-routes';
import { questionGroupRoutes } from './modules/question-bank/question-group-routes';
import { questionRoutes } from './modules/question-bank/question-routes';
import { readSubjects } from './modules/curriculum/read-subjects';
import { readCurrentUser } from './modules/identity/read-current-user';

const app = new OpenAPIHono<{
  Bindings: SupabaseBindings &
    SupabaseJwtBindings & {
      API_DOCS_ENABLED?: string;
    };
  Variables: { requestId: string; userId: string; accessToken: string };
}>();

app.use('*', async (c, next) => {
  const requestId = crypto.randomUUID();
  c.set('requestId', requestId);
  c.header('X-Request-Id', requestId);
  await next();
  console.info('API request completed', {
    requestId,
    method: c.req.method,
    status: c.res.status,
  });
});

app.openapi(
  createRoute({
    method: 'get',
    path: '/api/v1/health',
    responses: {
      200: {
        description: 'API is ready',
        content: { 'application/json': { schema: healthResponseSchema } },
      },
    },
  }),
  (c) => c.json({ status: 'ok' as const, time: new Date().toISOString() }, 200),
);

app.get('/api/health', (c) => c.json({ status: 'ok' }));

app.openAPIRegistry.registerComponent('securitySchemes', 'bearerAuth', {
  type: 'http',
  scheme: 'bearer',
  bearerFormat: 'JWT',
});
app.openapi(
  createRoute({
    method: 'get',
    path: '/api/v1/auth/session',
    summary: 'Verify the caller session',
    middleware: [requireBearer] as const,
    security: [{ bearerAuth: [] }],
    responses: {
      200: {
        description: 'Verified user identity',
        content: { 'application/json': { schema: authSessionResponseSchema } },
      },
      401: {
        description: 'Missing or invalid access token',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      503: {
        description: 'Authentication temporarily unavailable',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
    },
  }),
  (c) => c.json({ userId: c.var.userId }, 200),
);

app.openapi(
  createRoute({
    method: 'get',
    path: '/api/v1/me',
    summary: 'Read the caller profile and roles',
    middleware: [requireBearer] as const,
    security: [{ bearerAuth: [] }],
    responses: {
      200: {
        description: 'Profile and role names of the caller',
        content: { 'application/json': { schema: currentUserResponseSchema } },
      },
      401: {
        description: 'Missing or invalid access token',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      404: {
        description: 'The caller has no profile',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      503: {
        description: 'Profile temporarily unavailable',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
    },
  }),
  async (c) => {
    const result = await readCurrentUser(
      c.var.userId,
      c.var.accessToken,
      c.env,
    );
    if (result.kind === 'found') return c.json(result.user, 200);
    if (result.kind === 'missing') {
      return c.json(
        {
          title: 'Profile not found',
          status: 404,
          code: 'PROFILE_NOT_FOUND',
          requestId: c.var.requestId,
        },
        404,
        { 'Content-Type': 'application/problem+json' },
      );
    }
    console.error('Profile lookup failed', { requestId: c.var.requestId });
    return c.json(
      {
        title: 'Profile unavailable',
        status: 503,
        code: 'PROFILE_UNAVAILABLE',
        requestId: c.var.requestId,
      },
      503,
      { 'Content-Type': 'application/problem+json' },
    );
  },
);

app.openapi(
  createRoute({
    method: 'get',
    path: '/api/v1/subjects',
    summary: 'List curriculum subjects in display order',
    middleware: [requireBearer] as const,
    security: [{ bearerAuth: [] }],
    responses: {
      200: {
        description: 'Ordered curriculum subjects',
        content: { 'application/json': { schema: subjectsResponseSchema } },
      },
      401: {
        description: 'Missing or invalid access token',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      503: {
        description: 'Curriculum subjects temporarily unavailable',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
    },
  }),
  async (c) => {
    c.header('Cache-Control', 'no-store');
    const result = await readSubjects(c.var.accessToken, c.env);
    if (result.kind === 'ok') return c.json(result.data, 200);
    console.error('Subjects lookup failed', { requestId: c.var.requestId });
    return c.json(
      {
        title: 'Subjects unavailable',
        status: 503,
        code: 'SUBJECTS_UNAVAILABLE',
        requestId: c.var.requestId,
      },
      503,
      { 'Content-Type': 'application/problem+json' },
    );
  },
);

app.openapi(
  createRoute({
    method: 'get',
    path: '/api/v1/admin/access',
    summary: 'Verify administrator access',
    middleware: [requireBearer, requireRole('Admin')] as const,
    security: [{ bearerAuth: [] }],
    responses: {
      200: {
        description: 'Administrator role confirmed',
        content: { 'application/json': { schema: adminAccessResponseSchema } },
      },
      401: {
        description: 'Missing or invalid access token',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      403: {
        description: 'Administrator role required',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      503: {
        description: 'Authentication or authorization temporarily unavailable',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
    },
  }),
  (c) => c.json({ allowed: true as const }, 200),
);

app.openapi(
  createRoute({
    method: 'get',
    path: '/api/v1/preview/examples',
    summary: 'Read synthetic examples from Supabase',
    responses: {
      200: {
        description: 'Synthetic preview examples',
        content: {
          'application/json': { schema: previewExamplesResponseSchema },
        },
      },
      500: {
        description: 'Unable to load the examples',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
    },
  }),
  async (c) => {
    c.header('Cache-Control', 'no-store');
    return c.json(await readPreviewExamples(c.env), 200);
  },
);

app.route('/', attemptRoutes);
app.route('/', dashboardRoutes);
app.route('/', studyPlanRoutes);
app.route('/', mistakesRoutes);
app.route('/', examRoutes);
app.route('/', adminTopicRoutes);
app.route('/', lessonRoutes);
app.route('/', learnerLessonRoutes);
app.route('/', resourceRoutes);
app.route('/', resourceAccessRoutes);
app.route('/', resourceSearchRoutes);
app.route('/', questionGroupRoutes);
app.route('/', questionRoutes);
app.route('/', topicRoutes);

app.doc31('/api/v1/openapi.json', {
  openapi: '3.1.0',
  info: { title: 'V-ACT Learning Platform API', version: '1.0.0' },
});

app.use('/api/v1/docs', async (c, next) => {
  if (c.env?.API_DOCS_ENABLED !== 'true') {
    return c.notFound();
  }
  await next();
});
app.get('/api/v1/docs', swaggerUI({ url: '/api/v1/openapi.json' }));

app.notFound((c) =>
  c.json(
    {
      title: 'Route not found',
      status: 404,
      code: 'NOT_FOUND',
      requestId: c.var.requestId,
    },
    404,
    { 'Content-Type': 'application/problem+json' },
  ),
);

app.onError((_error, c) => {
  console.error('Unhandled API error', { requestId: c.var.requestId });
  return c.json(
    {
      title: 'Internal server error',
      status: 500,
      code: 'INTERNAL_ERROR',
      requestId: c.var.requestId,
    },
    500,
    { 'Content-Type': 'application/problem+json' },
  );
});

export default app;
