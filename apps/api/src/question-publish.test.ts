import {
  problemDetailsSchema,
  publishQuestionResponseSchema,
  QUESTION_PUBLISH_ERRORS,
  type QuestionPublishErrorCode,
} from '@vact/contracts';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import app from './index';

type Role = 'Student' | 'Teacher' | 'Admin';

const questionId = '00000000-0000-4000-8000-000000002901';
const versionId = '00000000-0000-4000-8000-000000002911';
const teacherId = '00000000-0000-4000-8000-000000000003';
const studentId = '00000000-0000-4000-8000-000000000001';

describe('T029.3 question publish stable business errors (API)', () => {
  let key: Awaited<ReturnType<typeof generateKeyPair>>;
  let jwks: { keys: unknown[] };
  let project: string;
  let rpcResponse: Response;

  beforeAll(async () => {
    key = await generateKeyPair('ES256');
    jwks = {
      keys: [
        {
          ...(await exportJWK(key.publicKey)),
          kid: 'test-key-publish',
          alg: 'ES256',
          use: 'sig',
        },
      ],
    };
  });

  beforeEach(() => {
    project = `https://pub-${crypto.randomUUID()}.supabase.co`;
    rpcResponse = Response.json([
      {
        question_id: questionId,
        question_version_id: versionId,
        version_no: 1,
        version_status: 'published',
        question_status: 'published',
      },
    ]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function signToken(userId: string) {
    return new SignJWT({ sub: userId, role: 'authenticated' })
      .setProtectedHeader({ alg: 'ES256', kid: 'test-key-publish' })
      .setIssuer(`${project}/auth/v1`)
      .setAudience('authenticated')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(key.privateKey);
  }

  function mockSupabase(role: Role, rpcCalled?: { count: number }) {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;

      if (url.endsWith('/auth/v1/.well-known/jwks.json')) {
        return Response.json(jwks);
      }
      if (url.endsWith('/rest/v1/rpc/has_current_role')) {
        const parsed = JSON.parse(String(init?.body ?? '{}')) as {
          role_name?: string;
        };
        return Response.json(parsed.role_name === role);
      }
      if (url.endsWith('/rest/v1/rpc/publish_question')) {
        if (rpcCalled) rpcCalled.count += 1;
        return rpcResponse.clone();
      }
      return new Response('unexpected', { status: 500 });
    });
  }

  function makeEnv() {
    return {
      SUPABASE_URL: project,
      SUPABASE_PUBLISHABLE_KEY: 'publishable-test-key',
    };
  }

  async function callPublish(token?: string) {
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    return app.request(
      `/api/v1/admin/questions/${questionId}/publish`,
      { method: 'POST', headers },
      makeEnv(),
    );
  }

  it('publishes a valid question for a Teacher with no-store caching', async () => {
    mockSupabase('Teacher');
    const token = await signToken(teacherId);

    const res = await callPublish(token);
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(publishQuestionResponseSchema.parse(await res.json())).toEqual({
      questionId,
      questionVersionId: versionId,
      versionNo: 1,
      versionStatus: 'published',
      questionStatus: 'published',
    });
  });

  it('returns 401 without token and blocks Student with 403 before calling RPC', async () => {
    const rpcCalled = { count: 0 };
    mockSupabase('Student', rpcCalled);

    const unauth = await callPublish();
    expect(unauth.status).toBe(401);

    const token = await signToken(studentId);
    const forbidden = await callPublish(token);
    expect(forbidden.status).toBe(403);
    expect(rpcCalled.count).toBe(0);
  });

  const fixtureCases: Array<{
    sqlCode: string;
    sqlMessage: string;
    expectedCode: QuestionPublishErrorCode;
  }> = [
    {
      sqlCode: '42501',
      sqlMessage: 'cannot publish another teacher question',
      expectedCode: 'QUESTION_FORBIDDEN',
    },
    {
      sqlCode: 'P0002',
      sqlMessage: 'question not found',
      expectedCode: 'QUESTION_NOT_FOUND',
    },
    {
      sqlCode: '55000',
      sqlMessage: 'archived questions cannot be published',
      expectedCode: 'QUESTION_ARCHIVED',
    },
    {
      sqlCode: '55000',
      sqlMessage: 'no draft version to publish',
      expectedCode: 'QUESTION_NO_DRAFT_VERSION',
    },
    {
      sqlCode: '55000',
      sqlMessage: 'question content is required',
      expectedCode: 'QUESTION_CONTENT_EMPTY',
    },
    {
      sqlCode: '55000',
      sqlMessage: 'question must have at least 2 options',
      expectedCode: 'QUESTION_OPTIONS_INSUFFICIENT',
    },
    {
      sqlCode: '55000',
      sqlMessage: 'question version is missing answer key',
      expectedCode: 'QUESTION_ANSWER_KEY_MISSING',
    },
    {
      sqlCode: '55000',
      sqlMessage: 'answer key option does not belong to this question version',
      expectedCode: 'QUESTION_ANSWER_KEY_INVALID',
    },
    {
      sqlCode: '55000',
      sqlMessage: 'invalid scoring rule version',
      expectedCode: 'QUESTION_SCORING_RULE_INVALID',
    },
    {
      sqlCode: '55000',
      sqlMessage: 'question version must have at least one topic',
      expectedCode: 'QUESTION_TOPIC_MISSING',
    },
    {
      sqlCode: '55000',
      sqlMessage: 'question version must have exactly one primary topic',
      expectedCode: 'QUESTION_PRIMARY_TOPIC_INVALID',
    },
    {
      sqlCode: '55000',
      sqlMessage: 'question topic weights must sum to 1',
      expectedCode: 'QUESTION_TOPIC_WEIGHT_INVALID',
    },
    {
      sqlCode: '55000',
      sqlMessage: 'question topic must belong to question subject',
      expectedCode: 'QUESTION_TOPIC_SUBJECT_MISMATCH',
    },
  ];

  it.each(fixtureCases)(
    'maps $sqlCode "$sqlMessage" to $expectedCode with Vietnamese title',
    async ({ sqlCode, sqlMessage, expectedCode }) => {
      mockSupabase('Teacher');
      rpcResponse = Response.json(
        { code: sqlCode, message: sqlMessage },
        { status: 400 },
      );

      const token = await signToken(teacherId);
      const res = await callPublish(token);
      const expected = QUESTION_PUBLISH_ERRORS[expectedCode];

      expect(res.status).toBe(expected.status);
      expect(res.headers.get('Content-Type')).toContain(
        'application/problem+json',
      );
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      const body = problemDetailsSchema.parse(await res.json());
      expect(body.code).toBe(expectedCode);
      expect(body.status).toBe(expected.status);
      expect(body.title).toBe(expected.title);
      expect(body.requestId).toBeTruthy();
      expect(body.title).not.toContain(sqlMessage);
    },
  );

  it('handles Admin publish, invalid UUID, missing bindings, SQL 22023, unknown 55000, and infra 503', async () => {
    mockSupabase('Admin');
    const token = await signToken(teacherId);

    const adminRes = await callPublish(token);
    expect(adminRes.status).toBe(200);

    const badUuid = await app.request(
      '/api/v1/admin/questions/not-a-uuid/publish',
      { method: 'POST', headers: { Authorization: `Bearer ${token}` } },
      makeEnv(),
    );
    expect(badUuid.status).toBe(400);
    expect(badUuid.headers.get('Cache-Control')).toBe('no-store');
    expect((await badUuid.json()).code).toBe('INVALID_QUESTION_INPUT');

    const missingEnv = await app.request(
      `/api/v1/admin/questions/${questionId}/publish`,
      { method: 'POST', headers: { Authorization: `Bearer ${token}` } },
      {},
    );
    expect(missingEnv.status).toBe(503);
    expect((await missingEnv.json()).code).toBe('AUTH_UNAVAILABLE');

    rpcResponse = Response.json(
      { code: '22023', message: 'question_id is required' },
      { status: 400 },
    );
    expect((await callPublish(token)).status).toBe(400);

    rpcResponse = Response.json(
      { code: '55000', message: 'unexpected state error' },
      { status: 400 },
    );
    const conflictRes = await callPublish(token);
    expect(conflictRes.status).toBe(409);
    expect((await conflictRes.json()).code).toBe('QUESTION_PUBLISH_CONFLICT');

    rpcResponse = Response.json(
      { code: '08006', message: 'connection failure' },
      { status: 500 },
    );
    const infraRes = await callPublish(token);
    expect(infraRes.status).toBe(503);
    expect((await infraRes.json()).code).toBe('QUESTIONS_UNAVAILABLE');
  });

  it('documents all publish response statuses in OpenAPI without answer fields', async () => {
    const res = await app.request('/api/v1/openapi.json');
    expect(res.status).toBe(200);
    const spec = (await res.json()) as {
      paths?: Record<string, { post?: { responses?: Record<string, unknown> } }>;
    };
    const responses =
      spec.paths?.['/api/v1/admin/questions/{id}/publish']?.post?.responses ??
      {};
    expect(Object.keys(responses).sort()).toEqual([
      '200',
      '400',
      '401',
      '403',
      '404',
      '409',
      '422',
      '503',
    ]);
    const serialized = JSON.stringify(
      spec.paths?.['/api/v1/admin/questions/{id}/publish'],
    );
    expect(serialized).not.toContain('correctOptionIndex');
    expect(serialized).not.toContain('scoringRuleVersion');
  });
});

describe('T029.5 publish validation and double-publish flows (API)', () => {
  let key: Awaited<ReturnType<typeof generateKeyPair>>;
  let jwks: { keys: unknown[] };
  let project: string;

  beforeAll(async () => {
    key = await generateKeyPair('ES256');
    jwks = {
      keys: [
        {
          ...(await exportJWK(key.publicKey)),
          kid: 'test-key-publish-matrix',
          alg: 'ES256',
          use: 'sig',
        },
      ],
    };
  });

  beforeEach(() => {
    project = `https://pubm-${crypto.randomUUID()}.supabase.co`;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function signTeacherToken() {
    return new SignJWT({ sub: teacherId, role: 'authenticated' })
      .setProtectedHeader({ alg: 'ES256', kid: 'test-key-publish-matrix' })
      .setIssuer(`${project}/auth/v1`)
      .setAudience('authenticated')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(key.privateKey);
  }

  function mockSequence(responses: Response[]) {
    let callIndex = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;

      if (url.endsWith('/auth/v1/.well-known/jwks.json')) {
        return Response.json(jwks);
      }
      if (url.endsWith('/rest/v1/rpc/has_current_role')) {
        const parsed = JSON.parse(String(init?.body ?? '{}')) as {
          role_name?: string;
        };
        return Response.json(parsed.role_name === 'Teacher');
      }
      if (url.endsWith('/rest/v1/rpc/publish_question')) {
        const res = responses[callIndex];
        callIndex += 1;
        if (!res) {
          return new Response('unexpected extra call', { status: 500 });
        }
        return res.clone();
      }
      return new Response('unexpected', { status: 500 });
    });
    return { getCallCount: () => callIndex };
  }

  function expectNoAnswerFields(raw: unknown) {
    expect(raw).not.toHaveProperty('correctOptionIndex');
    expect(raw).not.toHaveProperty('scoringRuleVersion');
    expect(raw).not.toHaveProperty('correct_option_id');
    expect(raw).not.toHaveProperty('correct_option_index');
    expect(raw).not.toHaveProperty('scoring_rule_version');
  }

  function postPublish(token: string) {
    return app.request(
      `/api/v1/admin/questions/${questionId}/publish`,
      { method: 'POST', headers: { Authorization: `Bearer ${token}` } },
      {
        SUPABASE_URL: project,
        SUPABASE_PUBLISHABLE_KEY: 'publishable-test-key',
      },
    );
  }

  it('publishes a valid question without leaking answer data', async () => {
    const rpc = mockSequence([
      Response.json([
        {
          question_id: questionId,
          question_version_id: versionId,
          version_no: 1,
          version_status: 'published',
          question_status: 'published',
        },
      ]),
    ]);
    const token = await signTeacherToken();

    const res = await postPublish(token);
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const raw = await res.json();
    expect(publishQuestionResponseSchema.parse(raw)).toEqual({
      questionId,
      questionVersionId: versionId,
      versionNo: 1,
      versionStatus: 'published',
      questionStatus: 'published',
    });
    expectNoAnswerFields(raw);
    expect(rpc.getCallCount()).toBe(1);
  });

  it('returns 422 Problem Details for missing answer key', async () => {
    const sqlMessage = 'question version is missing answer key';
    const rpc = mockSequence([
      Response.json({ code: '55000', message: sqlMessage }, { status: 400 }),
    ]);
    const token = await signTeacherToken();

    const res = await postPublish(token);
    expect(res.status).toBe(422);
    expect(res.headers.get('Content-Type')).toContain(
      'application/problem+json',
    );
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const body = problemDetailsSchema.parse(await res.json());
    expect(body.status).toBe(422);
    expect(body.code).toBe('QUESTION_ANSWER_KEY_MISSING');
    expect(body.title).toBe(
      QUESTION_PUBLISH_ERRORS.QUESTION_ANSWER_KEY_MISSING.title,
    );
    expect(body.title).not.toContain(sqlMessage);
    expect(body.requestId).toBeTruthy();
    expect(rpc.getCallCount()).toBe(1);
  });

  it('returns 422 Problem Details for invalid topic weight sum', async () => {
    const sqlMessage = 'question topic weights must sum to 1';
    const rpc = mockSequence([
      Response.json({ code: '55000', message: sqlMessage }, { status: 400 }),
    ]);
    const token = await signTeacherToken();

    const res = await postPublish(token);
    expect(res.status).toBe(422);
    expect(res.headers.get('Content-Type')).toContain(
      'application/problem+json',
    );
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const body = problemDetailsSchema.parse(await res.json());
    expect(body.status).toBe(422);
    expect(body.code).toBe('QUESTION_TOPIC_WEIGHT_INVALID');
    expect(body.title).toBe(
      QUESTION_PUBLISH_ERRORS.QUESTION_TOPIC_WEIGHT_INVALID.title,
    );
    expect(body.title).not.toContain(sqlMessage);
    expect(body.requestId).toBeTruthy();
    expect(rpc.getCallCount()).toBe(1);
  });

  it('returns 200 on first publish and 409 QUESTION_NO_DRAFT_VERSION on second publish', async () => {
    const sqlMessage = 'no draft version to publish';
    const rpc = mockSequence([
      Response.json([
        {
          question_id: questionId,
          question_version_id: versionId,
          version_no: 1,
          version_status: 'published',
          question_status: 'published',
        },
      ]),
      Response.json({ code: '55000', message: sqlMessage }, { status: 400 }),
    ]);
    const token = await signTeacherToken();

    const first = await postPublish(token);
    expect(first.status).toBe(200);
    expect(first.headers.get('Cache-Control')).toBe('no-store');
    const firstRaw = await first.json();
    expect(publishQuestionResponseSchema.parse(firstRaw)).toEqual({
      questionId,
      questionVersionId: versionId,
      versionNo: 1,
      versionStatus: 'published',
      questionStatus: 'published',
    });
    expectNoAnswerFields(firstRaw);

    const second = await postPublish(token);
    expect(second.status).toBe(409);
    expect(second.headers.get('Content-Type')).toContain(
      'application/problem+json',
    );
    expect(second.headers.get('Cache-Control')).toBe('no-store');
    const body = problemDetailsSchema.parse(await second.json());
    expect(body.status).toBe(409);
    expect(body.code).toBe('QUESTION_NO_DRAFT_VERSION');
    expect(body.title).toBe(
      QUESTION_PUBLISH_ERRORS.QUESTION_NO_DRAFT_VERSION.title,
    );
    expect(body.title).not.toContain(sqlMessage);
    expect(body.requestId).toBeTruthy();
    expect(rpc.getCallCount()).toBe(2);
  });
});
