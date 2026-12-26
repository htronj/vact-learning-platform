import { createRoute, OpenAPIHono } from '@hono/zod-openapi';
import {
  authoringQuestionsResponseSchema,
  createQuestionVersionResponseSchema,
  importQuestionDraftsBodySchema,
  importQuestionDraftsResponseSchema,
  problemDetailsSchema,
  publishQuestionResponseSchema,
  QUESTION_PUBLISH_ERRORS,
  questionIdParamsSchema,
  questionVersionsResponseSchema,
  saveQuestionDraftBodySchema,
  saveQuestionDraftResponseSchema,
} from '@vact/contracts';
import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { SupabaseBindings } from '../../infrastructure/preview-examples';
import type { SupabaseJwtBindings } from '../../infrastructure/supabase-jwt';
import { requireBearer } from '../../middleware/require-bearer';
import { requireRole } from '../../middleware/require-role';
import { createQuestionStore, type QuestionFailure } from './question-store';

type QuestionEnv = {
  Bindings: SupabaseBindings & SupabaseJwtBindings;
  Variables: { requestId: string; userId: string; accessToken: string };
};
type QuestionContext = Context<QuestionEnv>;

const problem = <Status extends 400 | 403 | 404 | 409 | 422 | 503>(
  c: QuestionContext,
  status: Status,
  code: string,
  title: string,
) =>
  c.json({ title, status, code, requestId: c.var.requestId }, status, {
    'Content-Type': 'application/problem+json',
    'Cache-Control': 'no-store',
  });

const invalidQuestion = (c: QuestionContext) =>
  problem(c, 400, 'INVALID_QUESTION_INPUT', 'Invalid question input');

function unavailable(c: QuestionContext) {
  console.error('Question authoring failed', {
    code: 'QUESTIONS_UNAVAILABLE',
    requestId: c.var.requestId,
  });
  return problem(
    c,
    503,
    'QUESTIONS_UNAVAILABLE',
    'Questions temporarily unavailable',
  );
}

function mapListFailure(c: QuestionContext, kind: QuestionFailure) {
  if (kind === 'forbidden') {
    return problem(c, 403, 'FORBIDDEN', 'Insufficient permissions');
  }
  return unavailable(c);
}

function mapCreateFailure(c: QuestionContext, kind: QuestionFailure) {
  switch (kind) {
    case 'forbidden':
      return problem(c, 403, 'FORBIDDEN', 'Insufficient permissions');
    case 'invalid':
      return invalidQuestion(c);
    case 'subject_conflict':
      return problem(
        c,
        409,
        'QUESTION_SUBJECT_CONFLICT',
        'Subject does not exist',
      );
    default:
      return unavailable(c);
  }
}

function mapUpdateFailure(c: QuestionContext, kind: QuestionFailure) {
  switch (kind) {
    case 'forbidden':
      return problem(c, 403, 'FORBIDDEN', 'Insufficient permissions');
    case 'missing':
      return problem(c, 404, 'QUESTION_NOT_FOUND', 'Question not found');
    case 'invalid':
      return invalidQuestion(c);
    case 'not_draft':
      return problem(
        c,
        409,
        'QUESTION_NOT_DRAFT',
        'Only draft questions can be edited directly',
      );
    case 'subject_conflict':
      return problem(
        c,
        409,
        'QUESTION_SUBJECT_CONFLICT',
        'Subject does not exist',
      );
    default:
      return unavailable(c);
  }
}

export const questionRoutes = new OpenAPIHono<QuestionEnv>({
  defaultHook: (result, c) => {
    if (!result.success) return invalidQuestion(c);
  },
});

questionRoutes.onError((error, c) => {
  if (error instanceof HTTPException && error.status === 400) {
    return invalidQuestion(c);
  }
  throw error;
});

const authoringAuth: [typeof requireBearer, ReturnType<typeof requireRole>] = [
  requireBearer,
  requireRole('Teacher', 'Admin'),
];

const errorResponse = (description: string) => ({
  description,
  content: { 'application/problem+json': { schema: problemDetailsSchema } },
});

const commonErrors = {
  400: errorResponse('Invalid question input'),
  401: errorResponse('Missing or invalid access token'),
  403: errorResponse('Insufficient permissions'),
  503: errorResponse('Question bank temporarily unavailable'),
};

function getStore(c: QuestionContext) {
  return createQuestionStore(c.env, c.var.accessToken);
}

questionRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/api/v1/admin/questions',
    summary: 'List authoring questions for Teacher (own) or Admin (all)',
    middleware: authoringAuth,
    security: [{ bearerAuth: [] }],
    responses: {
      200: {
        description: 'Authoring question drafts and versions',
        content: {
          'application/json': { schema: authoringQuestionsResponseSchema },
        },
      },
      ...commonErrors,
    },
  }),
  async (c) => {
    c.header('Cache-Control', 'no-store');
    const store = getStore(c);
    if (!store) return unavailable(c);

    try {
      const result = await store.list();
      if (result.kind !== 'ok') return mapListFailure(c, result.kind);
      return c.json(result.data, 200);
    } catch (error) {
      if (error instanceof HTTPException) throw error;
      return unavailable(c);
    }
  },
);

questionRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/api/v1/admin/questions',
    summary: 'Create a question draft atomically across core and private schemas',
    middleware: authoringAuth,
    security: [{ bearerAuth: [] }],
    request: {
      body: {
        required: true,
        content: {
          'application/json': { schema: saveQuestionDraftBodySchema },
        },
      },
    },
    responses: {
      201: {
        description: 'Created question draft summary',
        content: {
          'application/json': { schema: saveQuestionDraftResponseSchema },
        },
      },
      409: {
        description: 'Referenced subject does not exist',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      ...commonErrors,
    },
  }),
  async (c) => {
    c.header('Cache-Control', 'no-store');
    const store = getStore(c);
    if (!store) return unavailable(c);

    try {
      const result = await store.createDraft(c.req.valid('json'));
      if (result.kind !== 'ok') return mapCreateFailure(c, result.kind);
      return c.json(result.data, 201);
    } catch (error) {
      if (error instanceof HTTPException) throw error;
      return unavailable(c);
    }
  },
);

questionRoutes.openapi(
  createRoute({
    method: 'put',
    path: '/api/v1/admin/questions/{id}',
    summary: 'Update an existing draft question atomically',
    middleware: authoringAuth,
    security: [{ bearerAuth: [] }],
    request: {
      params: questionIdParamsSchema,
      body: {
        required: true,
        content: {
          'application/json': { schema: saveQuestionDraftBodySchema },
        },
      },
    },
    responses: {
      200: {
        description: 'Updated question draft summary',
        content: {
          'application/json': { schema: saveQuestionDraftResponseSchema },
        },
      },
      404: {
        description: 'Question not found',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      409: {
        description: 'Question is not editable or subject does not exist',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      ...commonErrors,
    },
  }),
  async (c) => {
    c.header('Cache-Control', 'no-store');
    const store = getStore(c);
    if (!store) return unavailable(c);

    try {
      const { id } = c.req.valid('param');
      const result = await store.updateDraft(id, c.req.valid('json'));
      if (result.kind !== 'ok') return mapUpdateFailure(c, result.kind);
      return c.json(result.data, 200);
    } catch (error) {
      if (error instanceof HTTPException) throw error;
      return unavailable(c);
    }
  },
);

function mapListVersionsFailure(c: QuestionContext, kind: QuestionFailure) {
  switch (kind) {
    case 'forbidden':
      return problem(c, 403, 'FORBIDDEN', 'Insufficient permissions');
    case 'missing':
      return problem(c, 404, 'QUESTION_NOT_FOUND', 'Question not found');
    case 'invalid':
      return invalidQuestion(c);
    default:
      return unavailable(c);
  }
}

function mapCreateVersionFailure(c: QuestionContext, kind: QuestionFailure) {
  switch (kind) {
    case 'forbidden':
      return problem(c, 403, 'FORBIDDEN', 'Insufficient permissions');
    case 'missing':
      return problem(c, 404, 'QUESTION_NOT_FOUND', 'Question not found');
    case 'invalid':
      return invalidQuestion(c);
    case 'not_draft':
      return problem(
        c,
        409,
        'QUESTION_VERSION_CONFLICT',
        'Question cannot spawn a new draft version in its current state',
      );
    default:
      return unavailable(c);
  }
}

questionRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/api/v1/admin/questions/{id}/versions',
    summary: 'List all versions of one question for Admin or owner Teacher',
    middleware: authoringAuth,
    security: [{ bearerAuth: [] }],
    request: {
      params: questionIdParamsSchema,
    },
    responses: {
      200: {
        description: 'Question version history ordered newest first',
        content: {
          'application/json': { schema: questionVersionsResponseSchema },
        },
      },
      404: {
        description: 'Question not found',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      ...commonErrors,
    },
  }),
  async (c) => {
    c.header('Cache-Control', 'no-store');
    const store = getStore(c);
    if (!store) return unavailable(c);

    try {
      const { id } = c.req.valid('param');
      const result = await store.listVersions(id);
      if (result.kind !== 'ok') return mapListVersionsFailure(c, result.kind);
      return c.json(result.data, 200);
    } catch (error) {
      if (error instanceof HTTPException) throw error;
      return unavailable(c);
    }
  },
);

questionRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/api/v1/admin/questions/{id}/versions',
    summary: 'Clone the latest published question version into a new draft version',
    middleware: authoringAuth,
    security: [{ bearerAuth: [] }],
    request: {
      params: questionIdParamsSchema,
    },
    responses: {
      201: {
        description: 'Created draft question version summary',
        content: {
          'application/json': { schema: createQuestionVersionResponseSchema },
        },
      },
      404: {
        description: 'Question not found',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      409: {
        description: 'A draft version already exists or no published version exists',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      ...commonErrors,
    },
  }),
  async (c) => {
    c.header('Cache-Control', 'no-store');
    const store = getStore(c);
    if (!store) return unavailable(c);

    try {
      const { id } = c.req.valid('param');
      const result = await store.createVersion(id);
      if (result.kind !== 'ok') return mapCreateVersionFailure(c, result.kind);
      return c.json(result.data, 201);
    } catch (error) {
      if (error instanceof HTTPException) throw error;
      return unavailable(c);
    }
  },
);

questionRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/api/v1/admin/questions/{id}/publish',
    summary:
      'Publish the latest draft version of a question atomically with stable error codes',
    middleware: authoringAuth,
    security: [{ bearerAuth: [] }],
    request: {
      params: questionIdParamsSchema,
    },
    responses: {
      200: {
        description: 'Published question version summary',
        content: {
          'application/json': { schema: publishQuestionResponseSchema },
        },
      },
      404: {
        description: 'Question not found',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      409: {
        description: 'Question state conflicts with publish',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      422: {
        description: 'Question integrity rule failed (options, answer key, scoring rule, or topic weights)',
        content: {
          'application/problem+json': { schema: problemDetailsSchema },
        },
      },
      ...commonErrors,
    },
  }),
  async (c) => {
    c.header('Cache-Control', 'no-store');
    const store = getStore(c);
    if (!store) return unavailable(c);

    try {
      const { id } = c.req.valid('param');
      const result = await store.publishQuestion(id);
      if (result.kind === 'ok') return c.json(result.data, 200);
      if (result.kind === 'invalid') return invalidQuestion(c);
      if (result.kind === 'publish_error') {
        const entry = QUESTION_PUBLISH_ERRORS[result.code];
        return problem(c, entry.status, result.code, entry.title);
      }
      return unavailable(c);
    } catch (error) {
      if (error instanceof HTTPException) throw error;
      return unavailable(c);
    }
  },
);

const MAX_IMPORT_REQUEST_BYTES = 4 * 1024 * 1024;

questionRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/api/v1/admin/questions/import',
    summary:
      'Import validated question rows as drafts atomically with idempotency and hash deduplication',
    middleware: [
      ...authoringAuth,
      async (c, next) => {
        const rawLength = c.req.header('content-length');
        if (rawLength !== undefined) {
          const parsedLength = Number(rawLength);
          if (
            Number.isFinite(parsedLength) &&
            parsedLength > MAX_IMPORT_REQUEST_BYTES
          ) {
            return problem(
              c,
              400,
              'INVALID_QUESTION_INPUT',
              'Import payload exceeds 4 MB limit',
            );
          }
        }
        await next();
      },
    ] as const,
    security: [{ bearerAuth: [] }],
    request: {
      body: {
        required: true,
        content: {
          'application/json': { schema: importQuestionDraftsBodySchema },
        },
      },
    },
    responses: {
      200: {
        description: 'Replayed idempotent import job result',
        content: {
          'application/json': { schema: importQuestionDraftsResponseSchema },
        },
      },
      201: {
        description: 'Created bulk question draft import job',
        content: {
          'application/json': { schema: importQuestionDraftsResponseSchema },
        },
      },
      ...commonErrors,
    },
  }),
  async (c) => {
    c.header('Cache-Control', 'no-store');
    const store = getStore(c);
    if (!store) return unavailable(c);

    try {
      const body = c.req.valid('json');
      const result = await store.importDrafts(body);
      if (result.kind !== 'ok') {
        if (result.kind === 'forbidden') {
          return problem(c, 403, 'FORBIDDEN', 'Insufficient permissions');
        }
        if (result.kind === 'invalid') {
          return invalidQuestion(c);
        }
        return unavailable(c);
      }
      return c.json(result.data, result.data.replayed ? 200 : 201);
    } catch (error) {
      if (error instanceof HTTPException) throw error;
      return unavailable(c);
    }
  },
);
