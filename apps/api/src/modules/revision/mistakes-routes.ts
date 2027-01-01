import { createRoute, OpenAPIHono } from '@hono/zod-openapi';
import {
  listMistakesQuerySchema,
  listMistakesResponseSchema,
  mistakeDetailResponseSchema,
  mistakeQuestionIdParamsSchema,
  problemDetailsSchema,
  setMistakeReasonBodySchema,
  setMistakeReasonResponseSchema,
  startMistakeReviewBodySchema,
  startMistakeReviewHeadersSchema,
  startMistakeReviewResponseSchema,
} from '@vact/contracts';
import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import {
  getMyMistakeDetail,
  listMyMistakes,
  setMyMistakeReason,
  startMistakeReviewAttempt,
} from '../../infrastructure/mistakes';
import type { SupabaseBindings } from '../../infrastructure/preview-examples';
import type { SupabaseJwtBindings } from '../../infrastructure/supabase-jwt';
import { requireBearer } from '../../middleware/require-bearer';
import { requireRole } from '../../middleware/require-role';

type MistakesEnv = {
  Bindings: SupabaseBindings & SupabaseJwtBindings;
  Variables: { requestId: string; userId: string; accessToken: string };
};

const problem = <Status extends 400 | 403 | 404 | 409 | 503>(
  c: Context<MistakesEnv>,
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

export const mistakesRoutes = new OpenAPIHono<MistakesEnv>({
  defaultHook: (result, c) => {
    if (!result.success) {
      return problem(
        c,
        400,
        'INVALID_MISTAKE_REQUEST',
        'Invalid mistake request',
      );
    }
  },
});

mistakesRoutes.onError((error, c) => {
  if (
    (error instanceof HTTPException && error.status === 400) ||
    error instanceof SyntaxError
  ) {
    return problem(
      c,
      400,
      'INVALID_MISTAKE_REQUEST',
      'Invalid mistake request',
    );
  }
  throw error;
});

mistakesRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/api/v1/mistakes',
    summary: 'List caller released mistakes with filters and pagination',
    middleware: [
      requireBearer,
      requireRole('Student', 'Teacher', 'Admin'),
    ] as const,
    security: [{ bearerAuth: [] }],
    request: {
      query: listMistakesQuerySchema,
    },
    responses: {
      200: {
        description: 'Owner-scoped paginated released mistakes',
        content: {
          'application/json': { schema: listMistakesResponseSchema },
        },
      },
      400: errorResponse('Invalid filter or pagination parameters'),
      401: errorResponse('Missing or invalid access token'),
      403: errorResponse('Assigned role required'),
      503: errorResponse('Mistakes notebook temporarily unavailable'),
    },
  }),
  async (c) => {
    c.header('Cache-Control', 'no-store');
    const query = c.req.valid('query');
    const outcome = await listMyMistakes(c.env, c.var.accessToken, query);
    if (!outcome.ok) {
      if (outcome.kind === 'invalid') {
        return problem(
          c,
          400,
          'INVALID_MISTAKE_REQUEST',
          'Invalid mistake request',
        );
      }
      if (outcome.kind === 'forbidden') {
        return problem(c, 403, 'FORBIDDEN', 'Assigned role required');
      }
      console.error('Mistakes list failed', {
        code: 'MISTAKES_UNAVAILABLE',
        requestId: c.var.requestId,
      });
      return problem(
        c,
        503,
        'MISTAKES_UNAVAILABLE',
        'Mistakes notebook temporarily unavailable',
      );
    }
    return c.json(outcome.data, 200);
  },
);

mistakesRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/api/v1/mistakes/{questionId}',
    summary: 'Get pinned version detail and similar questions for a mistake',
    middleware: [
      requireBearer,
      requireRole('Student', 'Teacher', 'Admin'),
    ] as const,
    security: [{ bearerAuth: [] }],
    request: {
      params: mistakeQuestionIdParamsSchema,
    },
    responses: {
      200: {
        description:
          'Pinned wrong question version, feedback (if released), and similar questions',
        content: {
          'application/json': { schema: mistakeDetailResponseSchema },
        },
      },
      400: errorResponse('Invalid questionId'),
      401: errorResponse('Missing or invalid access token'),
      403: errorResponse('Assigned role required'),
      404: errorResponse('Mistake not found'),
      503: errorResponse('Mistakes notebook temporarily unavailable'),
    },
  }),
  async (c) => {
    c.header('Cache-Control', 'no-store');
    const { questionId } = c.req.valid('param');
    const outcome = await getMyMistakeDetail(
      c.env,
      c.var.accessToken,
      questionId,
    );
    if (!outcome.ok) {
      if (outcome.kind === 'invalid') {
        return problem(
          c,
          400,
          'INVALID_MISTAKE_REQUEST',
          'Invalid mistake request',
        );
      }
      if (outcome.kind === 'forbidden') {
        return problem(c, 403, 'FORBIDDEN', 'Assigned role required');
      }
      if (outcome.kind === 'not_found') {
        return problem(c, 404, 'MISTAKE_NOT_FOUND', 'Mistake not found');
      }
      console.error('Mistake detail failed', {
        code: 'MISTAKES_UNAVAILABLE',
        requestId: c.var.requestId,
      });
      return problem(
        c,
        503,
        'MISTAKES_UNAVAILABLE',
        'Mistakes notebook temporarily unavailable',
      );
    }
    return c.json(outcome.data, 200);
  },
);

mistakesRoutes.openapi(
  createRoute({
    method: 'patch',
    path: '/api/v1/mistakes/{questionId}/reason',
    summary: 'Save or clear the student-selected mistake reason',
    middleware: [
      requireBearer,
      requireRole('Student', 'Teacher', 'Admin'),
    ] as const,
    security: [{ bearerAuth: [] }],
    request: {
      params: mistakeQuestionIdParamsSchema,
      body: {
        content: { 'application/json': { schema: setMistakeReasonBodySchema } },
        required: true,
      },
    },
    responses: {
      200: {
        description: 'Updated student-selected mistake reason',
        content: {
          'application/json': { schema: setMistakeReasonResponseSchema },
        },
      },
      400: errorResponse('Invalid request body or questionId'),
      401: errorResponse('Missing or invalid access token'),
      403: errorResponse('Assigned role required'),
      404: errorResponse('Mistake not found'),
      503: errorResponse('Mistakes notebook temporarily unavailable'),
    },
  }),
  async (c) => {
    c.header('Cache-Control', 'no-store');
    const { questionId } = c.req.valid('param');
    const body = c.req.valid('json');
    const outcome = await setMyMistakeReason(
      c.env,
      c.var.accessToken,
      questionId,
      body.reason,
    );
    if (!outcome.ok) {
      if (outcome.kind === 'invalid') {
        return problem(
          c,
          400,
          'INVALID_MISTAKE_REQUEST',
          'Invalid mistake request',
        );
      }
      if (outcome.kind === 'forbidden') {
        return problem(c, 403, 'FORBIDDEN', 'Assigned role required');
      }
      if (outcome.kind === 'not_found') {
        return problem(c, 404, 'MISTAKE_NOT_FOUND', 'Mistake not found');
      }
      console.error('Mistake reason update failed', {
        code: 'MISTAKES_UNAVAILABLE',
        requestId: c.var.requestId,
      });
      return problem(
        c,
        503,
        'MISTAKES_UNAVAILABLE',
        'Mistakes notebook temporarily unavailable',
      );
    }
    return c.json(outcome.data, 200);
  },
);

mistakesRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/api/v1/mistakes/review-attempts',
    summary:
      'Create a MISTAKE_REVIEW attempt pinning each released wrong question version',
    middleware: [
      requireBearer,
      requireRole('Student', 'Teacher', 'Admin'),
    ] as const,
    security: [{ bearerAuth: [] }],
    request: {
      headers: startMistakeReviewHeadersSchema,
      body: {
        content: {
          'application/json': { schema: startMistakeReviewBodySchema },
        },
        required: true,
      },
    },
    responses: {
      200: {
        description: 'Replayed existing MISTAKE_REVIEW attempt',
        content: {
          'application/json': { schema: startMistakeReviewResponseSchema },
        },
      },
      201: {
        description: 'Created new MISTAKE_REVIEW attempt',
        content: {
          'application/json': { schema: startMistakeReviewResponseSchema },
        },
      },
      400: errorResponse('Invalid questionIds or Idempotency-Key'),
      401: errorResponse('Missing or invalid access token'),
      403: errorResponse('Assigned role required'),
      404: errorResponse('One or more mistakes not found or unreleased'),
      409: errorResponse('Idempotency key conflict'),
      503: errorResponse('Mistakes notebook temporarily unavailable'),
    },
  }),
  async (c) => {
    c.header('Cache-Control', 'no-store');
    const body = c.req.valid('json');
    const headers = c.req.valid('header');
    const outcome = await startMistakeReviewAttempt(
      c.env,
      c.var.accessToken,
      body.questionIds,
      headers['idempotency-key'],
    );
    if (!outcome.ok) {
      if (outcome.kind === 'invalid') {
        return problem(
          c,
          400,
          'INVALID_MISTAKE_REQUEST',
          'Invalid mistake request',
        );
      }
      if (outcome.kind === 'forbidden') {
        return problem(c, 403, 'FORBIDDEN', 'Assigned role required');
      }
      if (outcome.kind === 'not_found') {
        return problem(c, 404, 'MISTAKE_NOT_FOUND', 'Mistake not found');
      }
      if (outcome.kind === 'conflict') {
        return problem(
          c,
          409,
          'IDEMPOTENCY_CONFLICT',
          'Idempotency key conflict',
        );
      }
      console.error('Mistake review attempt creation failed', {
        code: 'MISTAKES_UNAVAILABLE',
        requestId: c.var.requestId,
      });
      return problem(
        c,
        503,
        'MISTAKES_UNAVAILABLE',
        'Mistakes notebook temporarily unavailable',
      );
    }
    return c.json(outcome.data, outcome.data.isReplay ? 200 : 201);
  },
);
