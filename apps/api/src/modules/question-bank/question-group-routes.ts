import { createRoute, OpenAPIHono } from '@hono/zod-openapi';
import {
  createQuestionGroupVersionResponseSchema,
  problemDetailsSchema,
  questionGroupIdParamsSchema,
  questionGroupsResponseSchema,
  questionGroupVersionsResponseSchema,
  saveQuestionGroupDraftBodySchema,
  saveQuestionGroupDraftResponseSchema,
} from '@vact/contracts';
import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { SupabaseBindings } from '../../infrastructure/preview-examples';
import type { SupabaseJwtBindings } from '../../infrastructure/supabase-jwt';
import { requireBearer } from '../../middleware/require-bearer';
import { requireRole } from '../../middleware/require-role';
import {
  createQuestionGroupStore,
  type QuestionGroupFailure,
} from './question-group-store';

type GroupEnv = {
  Bindings: SupabaseBindings & SupabaseJwtBindings;
  Variables: { requestId: string; userId: string; accessToken: string };
};
type GroupContext = Context<GroupEnv>;

const problem = <Status extends 400 | 403 | 404 | 409 | 503>(
  c: GroupContext,
  status: Status,
  code: string,
  title: string,
) =>
  c.json({ title, status, code, requestId: c.var.requestId }, status, {
    'Content-Type': 'application/problem+json',
    'Cache-Control': 'no-store',
  });

const invalidGroup = (c: GroupContext) =>
  problem(
    c,
    400,
    'INVALID_QUESTION_GROUP_INPUT',
    'Invalid question group input',
  );

function unavailable(c: GroupContext) {
  console.error('Question group authoring failed', {
    code: 'QUESTION_GROUPS_UNAVAILABLE',
    requestId: c.var.requestId,
  });
  return problem(
    c,
    503,
    'QUESTION_GROUPS_UNAVAILABLE',
    'Question groups temporarily unavailable',
  );
}

function mapListFailure(c: GroupContext, kind: QuestionGroupFailure) {
  if (kind === 'forbidden') {
    return problem(c, 403, 'FORBIDDEN', 'Insufficient permissions');
  }
  return unavailable(c);
}

function mapListVersionsFailure(c: GroupContext, kind: QuestionGroupFailure) {
  switch (kind) {
    case 'forbidden':
      return problem(c, 403, 'FORBIDDEN', 'Insufficient permissions');
    case 'missing':
      return problem(
        c,
        404,
        'QUESTION_GROUP_NOT_FOUND',
        'Question group not found',
      );
    case 'invalid':
      return invalidGroup(c);
    default:
      return unavailable(c);
  }
}

function mapCreateFailure(c: GroupContext, kind: QuestionGroupFailure) {
  switch (kind) {
    case 'forbidden':
      return problem(c, 403, 'FORBIDDEN', 'Insufficient permissions');
    case 'invalid':
      return invalidGroup(c);
    default:
      return unavailable(c);
  }
}

function mapFailure(
  c: GroupContext,
  kind: QuestionGroupFailure,
  conflictCode: string,
  conflictTitle: string,
) {
  switch (kind) {
    case 'forbidden':
      return problem(c, 403, 'FORBIDDEN', 'Insufficient permissions');
    case 'missing':
      return problem(
        c,
        404,
        'QUESTION_GROUP_NOT_FOUND',
        'Question group not found',
      );
    case 'invalid':
      return invalidGroup(c);
    case 'not_draft':
      return problem(c, 409, conflictCode, conflictTitle);
    default:
      return unavailable(c);
  }
}

export const questionGroupRoutes = new OpenAPIHono<GroupEnv>({
  defaultHook: (result, c) => {
    if (!result.success) return invalidGroup(c);
  },
});

questionGroupRoutes.onError((error, c) => {
  if (error instanceof HTTPException && error.status === 400) {
    return invalidGroup(c);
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
  400: errorResponse('Invalid question group input'),
  401: errorResponse('Missing or invalid access token'),
  403: errorResponse('Insufficient permissions'),
  503: errorResponse('Question groups temporarily unavailable'),
};

function getStore(c: GroupContext) {
  return createQuestionGroupStore(c.env, c.var.accessToken);
}

questionGroupRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/api/v1/admin/question-groups',
    summary: 'List shared stimulus groups for Teacher (own) or Admin (all)',
    middleware: authoringAuth,
    security: [{ bearerAuth: [] }],
    responses: {
      200: {
        description: 'Latest summary for each stimulus group',
        content: {
          'application/json': { schema: questionGroupsResponseSchema },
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

questionGroupRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/api/v1/admin/question-groups',
    summary: 'Create a draft shared stimulus group (version 1)',
    middleware: authoringAuth,
    security: [{ bearerAuth: [] }],
    request: {
      body: {
        required: true,
        content: {
          'application/json': { schema: saveQuestionGroupDraftBodySchema },
        },
      },
    },
    responses: {
      201: {
        description: 'Created stimulus group draft summary',
        content: {
          'application/json': { schema: saveQuestionGroupDraftResponseSchema },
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

questionGroupRoutes.openapi(
  createRoute({
    method: 'put',
    path: '/api/v1/admin/question-groups/{id}',
    summary: 'Update the open draft version of a shared stimulus group',
    middleware: authoringAuth,
    security: [{ bearerAuth: [] }],
    request: {
      params: questionGroupIdParamsSchema,
      body: {
        required: true,
        content: {
          'application/json': { schema: saveQuestionGroupDraftBodySchema },
        },
      },
    },
    responses: {
      200: {
        description: 'Updated stimulus group draft summary',
        content: {
          'application/json': { schema: saveQuestionGroupDraftResponseSchema },
        },
      },
      404: errorResponse('Question group not found'),
      409: errorResponse('Only draft question groups can be edited directly'),
      ...commonErrors,
    },
  }),
  async (c) => {
    c.header('Cache-Control', 'no-store');
    const store = getStore(c);
    if (!store) return unavailable(c);

    try {
      const result = await store.updateDraft(
        c.req.valid('param').id,
        c.req.valid('json'),
      );
      if (result.kind !== 'ok') {
        return mapFailure(
          c,
          result.kind,
          'QUESTION_GROUP_NOT_DRAFT',
          'Only draft question groups can be edited directly',
        );
      }
      return c.json(result.data, 200);
    } catch (error) {
      if (error instanceof HTTPException) throw error;
      return unavailable(c);
    }
  },
);

questionGroupRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/api/v1/admin/question-groups/{id}/versions',
    summary: 'Spawn a new draft version from a published stimulus group',
    middleware: authoringAuth,
    security: [{ bearerAuth: [] }],
    request: {
      params: questionGroupIdParamsSchema,
    },
    responses: {
      201: {
        description: 'Created stimulus group draft version summary',
        content: {
          'application/json': {
            schema: createQuestionGroupVersionResponseSchema,
          },
        },
      },
      404: errorResponse('Question group not found'),
      409: errorResponse('Draft version already exists or group is not published'),
      ...commonErrors,
    },
  }),
  async (c) => {
    c.header('Cache-Control', 'no-store');
    const store = getStore(c);
    if (!store) return unavailable(c);

    try {
      const result = await store.createVersion(c.req.valid('param').id);
      if (result.kind !== 'ok') {
        return mapFailure(
          c,
          result.kind,
          'QUESTION_GROUP_VERSION_CONFLICT',
          'Cannot create a new draft version for this question group',
        );
      }
      return c.json(result.data, 201);
    } catch (error) {
      if (error instanceof HTTPException) throw error;
      return unavailable(c);
    }
  },
);

questionGroupRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/api/v1/admin/question-groups/{id}/versions',
    summary: 'List all versions of a shared stimulus group',
    middleware: authoringAuth,
    security: [{ bearerAuth: [] }],
    request: {
      params: questionGroupIdParamsSchema,
    },
    responses: {
      200: {
        description: 'Version history of the stimulus group',
        content: {
          'application/json': { schema: questionGroupVersionsResponseSchema },
        },
      },
      404: errorResponse('Question group not found'),
      ...commonErrors,
    },
  }),
  async (c) => {
    c.header('Cache-Control', 'no-store');
    const store = getStore(c);
    if (!store) return unavailable(c);

    try {
      const result = await store.listVersions(c.req.valid('param').id);
      if (result.kind !== 'ok') return mapListVersionsFailure(c, result.kind);
      return c.json(result.data, 200);
    } catch (error) {
      if (error instanceof HTTPException) throw error;
      return unavailable(c);
    }
  },
);
