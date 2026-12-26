import { createRoute, OpenAPIHono } from '@hono/zod-openapi';
import {
  createExamVersionResponseSchema,
  EXAM_PUBLISH_ERRORS,
  examDetailQuerySchema,
  examDetailResponseSchema,
  examIdParamsSchema,
  listExamsQuerySchema,
  listExamsResponseSchema,
  problemDetailsSchema,
  publishExamResponseSchema,
} from '@vact/contracts';
import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { SupabaseBindings } from '../../infrastructure/preview-examples';
import type { SupabaseJwtBindings } from '../../infrastructure/supabase-jwt';
import { requireBearer } from '../../middleware/require-bearer';
import { requireRole } from '../../middleware/require-role';
import {
  createExamStore,
  isExamPublishErrorCode,
  type ExamFailure,
} from './exam-store';

type ExamEnv = {
  Bindings: SupabaseBindings & SupabaseJwtBindings;
  Variables: { requestId: string; userId: string; accessToken: string };
};
type ExamContext = Context<ExamEnv>;

const problem = <Status extends 400 | 403 | 404 | 409 | 422 | 503>(
  c: ExamContext,
  status: Status,
  code: string,
  title: string,
) =>
  c.json({ title, status, code, requestId: c.var.requestId }, status, {
    'Content-Type': 'application/problem+json',
    'Cache-Control': 'no-store',
  });

const invalidExam = (c: ExamContext) =>
  problem(c, 400, 'INVALID_EXAM_INPUT', 'Invalid exam input');

function unavailable(c: ExamContext) {
  console.error('Exam operation failed', {
    code: 'EXAMS_UNAVAILABLE',
    requestId: c.var.requestId,
  });
  return problem(c, 503, 'EXAMS_UNAVAILABLE', 'Exams temporarily unavailable');
}

function mapListExamsFailure(c: ExamContext, kind: ExamFailure) {
  if (kind === 'invalid') return invalidExam(c);
  if (kind === 'EXAM_FORBIDDEN') {
    return problem(c, 403, kind, EXAM_PUBLISH_ERRORS[kind].title);
  }
  return unavailable(c);
}

function mapReadFailure(c: ExamContext, kind: ExamFailure) {
  if (kind === 'invalid') return invalidExam(c);
  if (kind === 'EXAM_FORBIDDEN') {
    return problem(c, 403, kind, EXAM_PUBLISH_ERRORS[kind].title);
  }
  if (kind === 'EXAM_NOT_FOUND') {
    return problem(c, 404, kind, EXAM_PUBLISH_ERRORS[kind].title);
  }
  return unavailable(c);
}

function mapPublishFailure(c: ExamContext, kind: ExamFailure) {
  if (kind === 'invalid') {
    return invalidExam(c);
  }
  if (isExamPublishErrorCode(kind)) {
    const spec = EXAM_PUBLISH_ERRORS[kind];
    switch (spec.status) {
      case 403:
        return problem(c, 403, kind, spec.title);
      case 404:
        return problem(c, 404, kind, spec.title);
      case 409:
        return problem(c, 409, kind, spec.title);
      case 422:
        return problem(c, 422, kind, spec.title);
    }
  }
  return unavailable(c);
}

function mapCreateVersionFailure(c: ExamContext, kind: ExamFailure) {
  if (kind === 'invalid') {
    return invalidExam(c);
  }
  if (isExamPublishErrorCode(kind)) {
    const spec = EXAM_PUBLISH_ERRORS[kind];
    switch (spec.status) {
      case 403:
        return problem(c, 403, kind, spec.title);
      case 404:
        return problem(c, 404, kind, spec.title);
      case 409:
        return problem(c, 409, kind, spec.title);
      case 422:
        return unavailable(c);
    }
  }
  return unavailable(c);
}

const examRoutes = new OpenAPIHono<ExamEnv>({
  defaultHook: (result, c) => {
    if (!result.success) {
      return invalidExam(c);
    }
  },
});

examRoutes.onError((error, c) => {
  if (error instanceof HTTPException && error.status === 400) {
    return invalidExam(c);
  }
  throw error;
});

examRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/api/v1/exams',
    summary: 'List exams visible to the signed-in caller',
    middleware: [requireBearer] as const,
    security: [{ bearerAuth: [] }],
    request: { query: listExamsQuerySchema },
    responses: {
      200: {
        description: 'Paginated exam list scoped to caller permissions',
        content: {
          'application/json': { schema: listExamsResponseSchema },
        },
      },
      400: {
        description: 'Invalid query parameters',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      401: {
        description: 'Missing or invalid access token',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      403: {
        description: 'Insufficient permissions',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      503: {
        description: 'Exams temporarily unavailable',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
    },
  }),
  async (c) => {
    c.header('Cache-Control', 'no-store');
    const store = createExamStore(c.env, c.var.accessToken);
    if (!store) return unavailable(c);

    try {
      const query = c.req.valid('query');
      const result = await store.listExams(query);
      if (!result.ok) return mapListExamsFailure(c, result.kind);
      return c.json(result.data, 200);
    } catch (error) {
      if (error instanceof HTTPException) throw error;
      return unavailable(c);
    }
  },
);

examRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/api/v1/exams/{examId}',
    summary:
      'Get exam detail without answer keys, explanations, hints, or scoring rules',
    middleware: [requireBearer] as const,
    security: [{ bearerAuth: [] }],
    request: {
      params: examIdParamsSchema,
      query: examDetailQuerySchema,
    },
    responses: {
      200: {
        description: 'Safe exam detail DTO scoped to caller permissions',
        content: {
          'application/json': { schema: examDetailResponseSchema },
        },
      },
      400: {
        description: 'Invalid exam ID or version ID',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      401: {
        description: 'Missing or invalid access token',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      403: {
        description: 'Teacher cannot view another teacher draft exam',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      404: {
        description:
          'Exam or version not found (also returned to Students for drafts)',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      503: {
        description: 'Exams temporarily unavailable',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
    },
  }),
  async (c) => {
    c.header('Cache-Control', 'no-store');
    const store = createExamStore(c.env, c.var.accessToken);
    if (!store) return unavailable(c);

    try {
      const { examId } = c.req.valid('param');
      const { versionId } = c.req.valid('query');
      const result = await store.getExamDetail(examId, versionId);
      if (!result.ok) return mapReadFailure(c, result.kind);
      return c.json(result.data, 200);
    } catch (error) {
      if (error instanceof HTTPException) throw error;
      return unavailable(c);
    }
  },
);

examRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/api/v1/admin/exams/{examId}/publish',
    summary: 'Atomically publish the active draft version of an exam',
    middleware: [requireBearer, requireRole('Teacher', 'Admin')] as const,
    security: [{ bearerAuth: [] }],
    request: { params: examIdParamsSchema },
    responses: {
      200: {
        description: 'Exam version published and locked immutably',
        content: {
          'application/json': { schema: publishExamResponseSchema },
        },
      },
      400: {
        description: 'Invalid exam ID',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      401: {
        description: 'Missing or invalid access token',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      403: {
        description: 'Insufficient permissions',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      404: {
        description: 'Exam not found',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      409: {
        description: 'Exam archived or missing draft version',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      422: {
        description: 'Exam failed publish integrity checks',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      503: {
        description: 'Exams temporarily unavailable',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
    },
  }),
  async (c) => {
    c.header('Cache-Control', 'no-store');
    const store = createExamStore(c.env, c.var.accessToken);
    if (!store) return unavailable(c);

    try {
      const { examId } = c.req.valid('param');
      const result = await store.publishExam(examId);
      if (!result.ok) {
        return mapPublishFailure(c, result.kind);
      }
      return c.json(result.data, 200);
    } catch (error) {
      if (error instanceof HTTPException) throw error;
      return unavailable(c);
    }
  },
);

examRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/api/v1/admin/exams/{examId}/versions',
    summary: 'Clone the latest published exam version into a new draft',
    middleware: [requireBearer, requireRole('Teacher', 'Admin')] as const,
    security: [{ bearerAuth: [] }],
    request: { params: examIdParamsSchema },
    responses: {
      201: {
        description:
          'New draft exam version created from latest published version',
        content: {
          'application/json': { schema: createExamVersionResponseSchema },
        },
      },
      400: {
        description: 'Invalid exam ID',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      401: {
        description: 'Missing or invalid access token',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      403: {
        description: 'Insufficient permissions',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      404: {
        description: 'Exam not found',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      409: {
        description:
          'Exam archived, active draft exists, or no published version',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      503: {
        description: 'Exams temporarily unavailable',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
    },
  }),
  async (c) => {
    c.header('Cache-Control', 'no-store');
    const store = createExamStore(c.env, c.var.accessToken);
    if (!store) return unavailable(c);

    try {
      const { examId } = c.req.valid('param');
      const result = await store.createExamVersion(examId);
      if (!result.ok) {
        return mapCreateVersionFailure(c, result.kind);
      }
      return c.json(result.data, 201);
    } catch (error) {
      if (error instanceof HTTPException) throw error;
      return unavailable(c);
    }
  },
);

export { examRoutes };
