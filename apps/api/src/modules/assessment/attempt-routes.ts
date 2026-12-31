import { createRoute, OpenAPIHono } from '@hono/zod-openapi';
import {
  ATTEMPT_ERRORS,
  attemptIdParamsSchema,
  attemptReviewResponseSchema,
  listAttemptsQuerySchema,
  listAttemptsResponseSchema,
  problemDetailsSchema,
  saveAttemptAnswersBodySchema,
  saveAttemptAnswersResponseSchema,
  startAttemptBodySchema,
  startAttemptHeadersSchema,
  startAttemptResponseSchema,
  studentAttemptPayloadSchema,
  submitAttemptHeadersSchema,
  submitAttemptResponseSchema,
} from '@vact/contracts';
import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { SupabaseBindings } from '../../infrastructure/preview-examples';
import type { SupabaseJwtBindings } from '../../infrastructure/supabase-jwt';
import { requireBearer } from '../../middleware/require-bearer';
import {
  createAttemptStore,
  isAttemptErrorCode,
  type AttemptFailure,
} from './attempt-store';

type AttemptEnv = {
  Bindings: SupabaseBindings & SupabaseJwtBindings;
  Variables: { requestId: string; userId: string; accessToken: string };
};
type AttemptContext = Context<AttemptEnv>;

const problem = <Status extends 400 | 403 | 404 | 409 | 415 | 503>(
  c: AttemptContext,
  status: Status,
  code: string,
  title: string,
) =>
  c.json({ title, status, code, requestId: c.var.requestId }, status, {
    'Content-Type': 'application/problem+json',
    'Cache-Control': 'no-store',
  });

const invalidAttempt = (c: AttemptContext) =>
  problem(c, 400, 'INVALID_ATTEMPT_INPUT', 'Invalid attempt input');

const unsupportedMediaType = (c: AttemptContext) =>
  problem(
    c,
    415,
    'UNSUPPORTED_MEDIA_TYPE',
    'Content-Type must be application/json',
  );

function unavailable(c: AttemptContext) {
  console.error('Attempt operation failed', {
    code: 'ATTEMPTS_UNAVAILABLE',
    requestId: c.var.requestId,
  });
  return problem(
    c,
    503,
    'ATTEMPTS_UNAVAILABLE',
    'Attempts temporarily unavailable',
  );
}

function mapStartAttemptFailure(c: AttemptContext, kind: AttemptFailure) {
  if (kind === 'invalid') {
    return invalidAttempt(c);
  }
  if (isAttemptErrorCode(kind)) {
    const spec = ATTEMPT_ERRORS[kind];
    switch (spec.status) {
      case 403:
        return problem(c, 403, kind, spec.title);
      case 404:
        return problem(c, 404, kind, spec.title);
      case 409:
        return problem(c, 409, kind, spec.title);
    }
  }
  return unavailable(c);
}

function mapGetAttemptFailure(c: AttemptContext, kind: AttemptFailure) {
  if (kind === 'invalid') {
    return invalidAttempt(c);
  }
  if (kind === 'ATTEMPT_FORBIDDEN') {
    return problem(c, 403, kind, ATTEMPT_ERRORS[kind].title);
  }
  if (kind === 'ATTEMPT_NOT_FOUND' || kind === 'ATTEMPT_EXAM_NOT_FOUND') {
    return problem(
      c,
      404,
      'ATTEMPT_NOT_FOUND',
      ATTEMPT_ERRORS.ATTEMPT_NOT_FOUND.title,
    );
  }
  return unavailable(c);
}

function mapSaveAttemptFailure(c: AttemptContext, kind: AttemptFailure) {
  if (kind === 'invalid') {
    return invalidAttempt(c);
  }
  if (kind === 'ATTEMPT_NOT_FOUND' || kind === 'ATTEMPT_EXAM_NOT_FOUND') {
    return problem(
      c,
      404,
      'ATTEMPT_NOT_FOUND',
      ATTEMPT_ERRORS.ATTEMPT_NOT_FOUND.title,
    );
  }
  if (isAttemptErrorCode(kind)) {
    const spec = ATTEMPT_ERRORS[kind];
    switch (spec.status) {
      case 403:
        return problem(c, 403, kind, spec.title);
      case 409:
        return problem(c, 409, kind, spec.title);
    }
  }
  return unavailable(c);
}

const attemptRoutes = new OpenAPIHono<AttemptEnv>({
  defaultHook: (result, c) => {
    if (!result.success) {
      return invalidAttempt(c);
    }
  },
});

attemptRoutes.onError((error, c) => {
  if (error instanceof HTTPException && error.status === 400) {
    return invalidAttempt(c);
  }
  if (error instanceof HTTPException && error.status === 415) {
    return unsupportedMediaType(c);
  }
  throw error;
});

attemptRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/api/v1/attempts',
    summary: 'List paginated attempt history belonging to the signed-in caller',
    middleware: [requireBearer] as const,
    security: [{ bearerAuth: [] }],
    request: {
      query: listAttemptsQuerySchema,
    },
    responses: {
      200: {
        description:
          'Paginated owner-scoped attempt history (scores suppressed until finalized)',
        content: {
          'application/json': { schema: listAttemptsResponseSchema },
        },
      },
      400: {
        description: 'Invalid pagination or filter query parameters',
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
        description: 'Caller does not have an assigned role',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      503: {
        description: 'Attempts temporarily unavailable',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
    },
  }),
  async (c) => {
    c.header('Cache-Control', 'no-store');
    const store = createAttemptStore(c.env, c.var.accessToken);
    if (!store) return unavailable(c);

    try {
      const query = c.req.valid('query');
      const result = await store.listMyAttempts(query);
      if (!result.ok) {
        if (result.kind === 'invalid') return invalidAttempt(c);
        if (result.kind === 'ATTEMPT_FORBIDDEN') {
          return problem(
            c,
            403,
            result.kind,
            ATTEMPT_ERRORS[result.kind].title,
          );
        }
        return unavailable(c);
      }
      return c.json(result.data, 200);
    } catch (error) {
      if (error instanceof HTTPException) throw error;
      return unavailable(c);
    }
  },
);

attemptRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/api/v1/attempts',
    summary:
      'Start a new exam attempt snapshot with optional Idempotency-Key support',
    middleware: [requireBearer] as const,
    security: [{ bearerAuth: [] }],
    request: {
      headers: startAttemptHeadersSchema,
      body: {
        required: true,
        content: {
          'application/json': { schema: startAttemptBodySchema },
        },
      },
    },
    responses: {
      200: {
        description:
          'Idempotent replay returning the existing attempt snapshot',
        content: {
          'application/json': { schema: startAttemptResponseSchema },
        },
      },
      201: {
        description: 'New attempt snapshot created',
        content: {
          'application/json': { schema: startAttemptResponseSchema },
        },
      },
      400: {
        description: 'Invalid request body or Idempotency-Key header',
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
        description: 'Caller does not have an assigned role',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      404: {
        description:
          'Published exam or exam version not found (uniform for all roles)',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      409: {
        description:
          'Idempotency-Key conflict with different payload or exam version not ready',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      415: {
        description: 'Unsupported Media Type (expected application/json)',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      503: {
        description: 'Attempts temporarily unavailable',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
    },
  }),
  async (c) => {
    c.header('Cache-Control', 'no-store');
    const store = createAttemptStore(c.env, c.var.accessToken);
    if (!store) return unavailable(c);

    try {
      const headers = c.req.valid('header');
      const body = c.req.valid('json');
      const result = await store.startAttempt(
        body,
        headers['idempotency-key'] ?? null,
      );
      if (!result.ok) {
        return mapStartAttemptFailure(c, result.kind);
      }
      return c.json(result.data, result.data.isReplay ? 200 : 201);
    } catch (error) {
      if (error instanceof HTTPException) throw error;
      return unavailable(c);
    }
  },
);

attemptRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/api/v1/attempts/{attemptId}',
    summary:
      'Read learner-safe attempt payload with zero answer keys, explanations, hints, or grading flags',
    middleware: [requireBearer] as const,
    security: [{ bearerAuth: [] }],
    request: { params: attemptIdParamsSchema },
    responses: {
      200: {
        description: 'Student-safe attempt payload ordered by snapshot order',
        content: {
          'application/json': { schema: studentAttemptPayloadSchema },
        },
      },
      400: {
        description: 'Invalid attempt ID',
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
        description: 'Caller does not have an assigned role',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      404: {
        description:
          'Attempt not found (also returned for another user attempt)',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      503: {
        description: 'Attempts temporarily unavailable',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
    },
  }),
  async (c) => {
    c.header('Cache-Control', 'no-store');
    const store = createAttemptStore(c.env, c.var.accessToken);
    if (!store) return unavailable(c);

    try {
      const { attemptId } = c.req.valid('param');
      const result = await store.getAttemptPayload(attemptId);
      if (!result.ok) {
        return mapGetAttemptFailure(c, result.kind);
      }
      return c.json(result.data, 200);
    } catch (error) {
      if (error instanceof HTTPException) throw error;
      return unavailable(c);
    }
  },
);

attemptRoutes.openapi(
  createRoute({
    method: 'put',
    path: '/api/v1/attempts/{attemptId}/answers',
    summary:
      'Atomically save a batch of learner answers and flags with optimistic revision and mutation receipt',
    middleware: [requireBearer] as const,
    security: [{ bearerAuth: [] }],
    request: {
      params: attemptIdParamsSchema,
      body: {
        required: true,
        content: {
          'application/json': { schema: saveAttemptAnswersBodySchema },
        },
      },
    },
    responses: {
      200: {
        description:
          'Answers saved (or idempotent mutation replay returned stored receipt)',
        content: {
          'application/json': { schema: saveAttemptAnswersResponseSchema },
        },
      },
      400: {
        description:
          'Invalid attempt ID, revision, mutationId, or answer items',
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
        description: 'Caller does not have an assigned role',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      404: {
        description:
          'Attempt not found (also returned for another user attempt)',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      409: {
        description:
          'Revision conflict, mutation payload conflict, finalized attempt, or committed expiry',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      415: {
        description: 'Unsupported Media Type (expected application/json)',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      503: {
        description: 'Attempts temporarily unavailable',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
    },
  }),
  async (c) => {
    c.header('Cache-Control', 'no-store');
    const store = createAttemptStore(c.env, c.var.accessToken);
    if (!store) return unavailable(c);

    try {
      const { attemptId } = c.req.valid('param');
      const body = c.req.valid('json');
      const result = await store.saveAttemptAnswers(attemptId, body);
      if (!result.ok) {
        return mapSaveAttemptFailure(c, result.kind);
      }
      return c.json(result.data, 200);
    } catch (error) {
      if (error instanceof HTTPException) throw error;
      return unavailable(c);
    }
  },
);

attemptRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/api/v1/attempts/{attemptId}/submit',
    summary:
      'Atomically finalize and score an attempt with optional Idempotency-Key support',
    middleware: [requireBearer] as const,
    security: [{ bearerAuth: [] }],
    request: {
      params: attemptIdParamsSchema,
      headers: submitAttemptHeadersSchema,
    },
    responses: {
      200: {
        description:
          'Attempt finalized and graded (or idempotent replay returned frozen score)',
        content: {
          'application/json': { schema: submitAttemptResponseSchema },
        },
      },
      400: {
        description: 'Invalid attempt ID or Idempotency-Key header',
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
        description: 'Caller does not have an assigned role',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      404: {
        description:
          'Attempt not found (also returned for another user attempt)',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      409: {
        description:
          'Idempotency-Key conflict with a different payload or state conflict',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      503: {
        description: 'Attempts temporarily unavailable',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
    },
  }),
  async (c) => {
    c.header('Cache-Control', 'no-store');
    const store = createAttemptStore(c.env, c.var.accessToken);
    if (!store) return unavailable(c);

    try {
      const { attemptId } = c.req.valid('param');
      const headers = c.req.valid('header');
      const result = await store.submitAttempt(
        attemptId,
        headers['idempotency-key'] ?? null,
      );
      if (!result.ok) {
        return mapSaveAttemptFailure(c, result.kind);
      }
      return c.json(result.data, 200);
    } catch (error) {
      if (error instanceof HTTPException) throw error;
      return unavailable(c);
    }
  },
);

attemptRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/api/v1/attempts/{attemptId}/review',
    summary:
      'Retrieve finalized attempt review strictly gated by release policy',
    middleware: [requireBearer] as const,
    security: [{ bearerAuth: [] }],
    request: {
      params: attemptIdParamsSchema,
    },
    responses: {
      200: {
        description:
          'Attempt review payload with unreleased score/feedback fields physically omitted',
        content: {
          'application/json': { schema: attemptReviewResponseSchema },
        },
      },
      400: {
        description: 'Invalid attempt ID',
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
        description: 'Caller does not have an assigned role',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      404: {
        description:
          'Attempt not found (also returned for another user attempt)',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      409: {
        description: 'Attempt is not yet finalized',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      503: {
        description: 'Attempts temporarily unavailable',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
    },
  }),
  async (c) => {
    c.header('Cache-Control', 'no-store');
    const store = createAttemptStore(c.env, c.var.accessToken);
    if (!store) return unavailable(c);

    try {
      const { attemptId } = c.req.valid('param');
      const result = await store.getAttemptReview(attemptId);
      if (!result.ok) {
        return mapSaveAttemptFailure(c, result.kind);
      }
      return c.json(result.data, 200);
    } catch (error) {
      if (error instanceof HTTPException) throw error;
      return unavailable(c);
    }
  },
);

export { attemptRoutes };
