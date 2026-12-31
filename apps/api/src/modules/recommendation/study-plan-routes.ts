import { createRoute, OpenAPIHono } from '@hono/zod-openapi';
import {
  generateStudyPlanBodySchema,
  patchStudyPlanItemBodySchema,
  patchStudyPlanItemResponseSchema,
  problemDetailsSchema,
  studentStudyPlanResponseSchema,
  studyPlanItemIdParamsSchema,
} from '@vact/contracts';
import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { SupabaseBindings } from '../../infrastructure/preview-examples';
import {
  adjustStudyPlanItem,
  generateAndSaveStudyPlan,
  readMyStudyPlan,
} from '../../infrastructure/study-plans';
import type { SupabaseJwtBindings } from '../../infrastructure/supabase-jwt';
import { requireBearer } from '../../middleware/require-bearer';
import { requireRole } from '../../middleware/require-role';

type StudyPlanEnv = {
  Bindings: SupabaseBindings & SupabaseJwtBindings;
  Variables: { requestId: string; userId: string; accessToken: string };
};

const problem = <Status extends 400 | 403 | 404 | 409 | 503>(
  c: Context<StudyPlanEnv>,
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

export const studyPlanRoutes = new OpenAPIHono<StudyPlanEnv>({
  defaultHook: (result, c) => {
    if (!result.success) {
      return problem(
        c,
        400,
        'INVALID_STUDY_PLAN_REQUEST',
        'Invalid study plan request',
      );
    }
  },
});

studyPlanRoutes.onError((error, c) => {
  if (
    (error instanceof HTTPException && error.status === 400) ||
    error instanceof SyntaxError
  ) {
    return problem(
      c,
      400,
      'INVALID_STUDY_PLAN_REQUEST',
      'Invalid study plan request',
    );
  }
  throw error;
});

studyPlanRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/api/v1/study-plan',
    summary: 'Read the caller active 7-day study plan and recommendations',
    middleware: [
      requireBearer,
      requireRole('Student', 'Teacher', 'Admin'),
    ] as const,
    security: [{ bearerAuth: [] }],
    responses: {
      200: {
        description:
          'Owner-scoped active study plan, recommendations, and settings',
        content: {
          'application/json': { schema: studentStudyPlanResponseSchema },
        },
      },
      401: errorResponse('Missing or invalid access token'),
      403: errorResponse('Assigned role required'),
      503: errorResponse('Study plan temporarily unavailable'),
    },
  }),
  async (c) => {
    c.header('Cache-Control', 'no-store');
    const outcome = await readMyStudyPlan(c.env, c.var.accessToken);
    if (!outcome.ok) {
      if (outcome.kind === 'forbidden') {
        return problem(c, 403, 'FORBIDDEN', 'Assigned role required');
      }
      console.error('Study plan read failed', {
        code: 'STUDY_PLAN_UNAVAILABLE',
        requestId: c.var.requestId,
      });
      return problem(
        c,
        503,
        'STUDY_PLAN_UNAVAILABLE',
        'Study plan temporarily unavailable',
      );
    }

    return c.json(outcome.data, 200);
  },
);

studyPlanRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/api/v1/study-plan/generate',
    summary: 'Generate and persist a deterministic 7-day study plan',
    middleware: [
      requireBearer,
      requireRole('Student', 'Teacher', 'Admin'),
    ] as const,
    security: [{ bearerAuth: [] }],
    request: {
      body: {
        required: false,
        content: {
          'application/json': { schema: generateStudyPlanBodySchema },
        },
      },
    },
    responses: {
      200: {
        description: 'Newly generated and persisted active study plan',
        content: {
          'application/json': { schema: studentStudyPlanResponseSchema },
        },
      },
      400: errorResponse('Invalid study plan generation request'),
      401: errorResponse('Missing or invalid access token'),
      403: errorResponse('Assigned role required'),
      409: errorResponse('Study plan conflict'),
      503: errorResponse('Study plan temporarily unavailable'),
    },
  }),
  async (c) => {
    c.header('Cache-Control', 'no-store');
    const body = c.req.valid('json');
    const outcome = await generateAndSaveStudyPlan(
      c.env,
      c.var.accessToken,
      body?.startDate,
    );
    if (!outcome.ok) {
      if (outcome.kind === 'forbidden') {
        return problem(c, 403, 'FORBIDDEN', 'Assigned role required');
      }
      if (outcome.kind === 'conflict') {
        return problem(c, 409, 'STUDY_PLAN_CONFLICT', 'Study plan conflict');
      }
      if (outcome.kind === 'invalid') {
        return problem(
          c,
          400,
          'INVALID_STUDY_PLAN_REQUEST',
          'Invalid study plan request',
        );
      }
      console.error('Study plan generation failed', {
        code: 'STUDY_PLAN_UNAVAILABLE',
        rpcCode: outcome.rpcCode,
        requestId: c.var.requestId,
      });
      return problem(
        c,
        503,
        'STUDY_PLAN_UNAVAILABLE',
        'Study plan temporarily unavailable',
      );
    }

    return c.json(outcome.data, 200);
  },
);

studyPlanRoutes.openapi(
  createRoute({
    method: 'patch',
    path: '/api/v1/study-plan/items/{id}',
    summary:
      'Adjust a study plan item (Admin verified; Teacher pending T060.2)',
    middleware: [requireBearer, requireRole('Teacher', 'Admin')] as const,
    security: [{ bearerAuth: [] }],
    request: {
      params: studyPlanItemIdParamsSchema,
      body: {
        required: true,
        content: {
          'application/json': { schema: patchStudyPlanItemBodySchema },
        },
      },
    },
    responses: {
      200: {
        description: 'Updated study plan item',
        content: {
          'application/json': { schema: patchStudyPlanItemResponseSchema },
        },
      },
      400: errorResponse('Invalid study plan item update'),
      401: errorResponse('Missing or invalid access token'),
      403: errorResponse('Authorized scope required'),
      404: errorResponse('Study plan item not found'),
      409: errorResponse('Duplicate study plan slot conflict'),
      503: errorResponse('Study plan temporarily unavailable'),
    },
  }),
  async (c) => {
    c.header('Cache-Control', 'no-store');
    const { id } = c.req.valid('param');
    const body = c.req.valid('json');
    const outcome = await adjustStudyPlanItem(
      c.env,
      c.var.accessToken,
      id,
      body,
    );
    if (!outcome.ok) {
      if (outcome.kind === 'forbidden') {
        return problem(
          c,
          403,
          'FORBIDDEN',
          'Authorized role or class scope required',
        );
      }
      if (outcome.kind === 'not_found') {
        return problem(
          c,
          404,
          'STUDY_PLAN_ITEM_NOT_FOUND',
          'Study plan item not found',
        );
      }
      if (outcome.kind === 'conflict') {
        return problem(c, 409, 'STUDY_PLAN_CONFLICT', 'Study plan conflict');
      }
      if (outcome.kind === 'invalid') {
        return problem(
          c,
          400,
          'INVALID_STUDY_PLAN_REQUEST',
          'Invalid study plan request',
        );
      }
      console.error('Study plan item adjustment failed', {
        code: 'STUDY_PLAN_UNAVAILABLE',
        rpcCode: outcome.rpcCode,
        requestId: c.var.requestId,
      });
      return problem(
        c,
        503,
        'STUDY_PLAN_UNAVAILABLE',
        'Study plan temporarily unavailable',
      );
    }

    return c.json(outcome.data, 200);
  },
);
