import {
  problemDetailsSchema,
  saveAttemptAnswersResponseSchema,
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
import { computeSavePayloadHash } from './modules/assessment/attempt-store';

const studentId = '00000000-0000-4000-8000-000000000001';
const attemptId = '00000000-0000-4000-8000-000000364001';
const aq1Id = '00000000-0000-4000-8000-000000364101';
const aq2Id = '00000000-0000-4000-8000-000000364102';
const opt1a = '00000000-0000-4000-8000-000000303001';

describe('T036.4 PUT /api/v1/attempts/{attemptId}/answers', () => {
  let key: Awaited<ReturnType<typeof generateKeyPair>>;
  let jwks: { keys: unknown[] };
  let project: string;
  let rpcResponse: Response;
  let lastRpcCall: {
    auth: string | null;
    body: Record<string, unknown>;
  } | null;

  beforeAll(async () => {
    key = await generateKeyPair('ES256');
    jwks = {
      keys: [
        {
          ...(await exportJWK(key.publicKey)),
          kid: 'test-key-attempt-save',
          alg: 'ES256',
          use: 'sig',
        },
      ],
    };
  });

  function makeSavedRow(overrides: Record<string, unknown> = {}) {
    return {
      outcome: 'SAVED',
      attempt_id: attemptId,
      status: 'IN_PROGRESS',
      revision: 1,
      server_now: '2026-12-30T08:05:00.000Z',
      saved_count: 2,
      is_replay: false,
      ...overrides,
    };
  }

  beforeEach(() => {
    project = `https://sv-${crypto.randomUUID()}.supabase.co`;
    lastRpcCall = null;
    rpcResponse = Response.json([makeSavedRow()]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function signToken(userId: string) {
    return new SignJWT({ sub: userId, role: 'authenticated' })
      .setProtectedHeader({ alg: 'ES256', kid: 'test-key-attempt-save' })
      .setIssuer(`${project}/auth/v1`)
      .setAudience('authenticated')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(key.privateKey);
  }

  function mockSupabase() {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      const headers = new Headers(init?.headers);

      if (url.endsWith('/auth/v1/.well-known/jwks.json')) {
        return Response.json(jwks);
      }
      if (url.endsWith('/rest/v1/rpc/save_attempt_answers')) {
        lastRpcCall = {
          auth: headers.get('Authorization'),
          body: JSON.parse(String(init?.body ?? '{}')) as Record<
            string,
            unknown
          >,
        };
        return rpcResponse.clone();
      }
      return new Response('unexpected', { status: 500 });
    });
  }

  function putAnswers(
    path: string,
    body: unknown,
    options: { token?: string; contentType?: string } = {},
  ) {
    const headers: Record<string, string> = {
      'Content-Type': options.contentType ?? 'application/json',
    };
    if (options.token) headers.Authorization = `Bearer ${options.token}`;
    return app.request(
      path,
      {
        method: 'PUT',
        headers,
        body: JSON.stringify(body),
      },
      {
        SUPABASE_URL: project,
        SUPABASE_PUBLISHABLE_KEY: 'publishable-test-key',
      },
    );
  }

  it('saves answer batch (200) with canonical SHA-256 payload_hash and supports idempotent replay', async () => {
    mockSupabase();
    const token = await signToken(studentId);
    const items = [
      {
        attemptQuestionId: aq2Id,
        selectedOptionId: null,
        isMarked: true,
      },
      {
        attemptQuestionId: aq1Id,
        selectedOptionId: opt1a,
        isMarked: false,
        timeSpentSeconds: 30,
      },
    ];

    const res = await putAnswers(
      `/api/v1/attempts/${attemptId}/answers`,
      { expectedRevision: 0, mutationId: 'mut-save-1', items },
      { token },
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('X-Request-Id')).toBeTruthy();

    const parsed = saveAttemptAnswersResponseSchema.parse(await res.json());
    expect(parsed).toEqual({
      attemptId,
      status: 'IN_PROGRESS',
      revision: 1,
      serverNow: '2026-12-30T08:05:00.000Z',
      savedCount: 2,
      isReplay: false,
    });

    // Hash is order-independent and case-insensitive across items.
    const expectedHash = await computeSavePayloadHash({
      expectedRevision: 0,
      items: [...items].reverse().map((item) => ({
        ...item,
        attemptQuestionId: item.attemptQuestionId.toUpperCase(),
        selectedOptionId: item.selectedOptionId
          ? item.selectedOptionId.toUpperCase()
          : null,
      })),
    });
    expect(lastRpcCall?.auth).toBe(`Bearer ${token}`);
    expect(lastRpcCall?.body.p_attempt_id).toBe(attemptId);
    expect(lastRpcCall?.body.p_expected_revision).toBe(0);
    expect(lastRpcCall?.body.p_mutation_id).toBe('mut-save-1');
    expect(lastRpcCall?.body.p_payload_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(lastRpcCall?.body.p_payload_hash).toBe(expectedHash);
    expect(lastRpcCall?.body.p_items).toEqual([
      {
        attempt_question_id: aq2Id,
        selected_option_id: null,
        is_marked: true,
      },
      {
        attempt_question_id: aq1Id,
        selected_option_id: opt1a,
        is_marked: false,
        time_spent_seconds: 30,
      },
    ]);

    rpcResponse = Response.json([makeSavedRow({ is_replay: true })]);
    const replay = await putAnswers(
      `/api/v1/attempts/${attemptId}/answers`,
      {
        expectedRevision: 0,
        mutationId: 'mut-save-1',
        items: [...items].reverse().map((item) => ({
          ...item,
          attemptQuestionId: item.attemptQuestionId.toUpperCase(),
          selectedOptionId: item.selectedOptionId
            ? item.selectedOptionId.toUpperCase()
            : null,
        })),
      },
      { token },
    );
    expect(replay.status).toBe(200);
    expect(lastRpcCall?.body.p_mutation_id).toBe('mut-save-1');
    expect(lastRpcCall?.body.p_payload_hash).toBe(expectedHash);
    expect(
      saveAttemptAnswersResponseSchema.parse(await replay.json()).isReplay,
    ).toBe(true);
  });

  it('maps stale revision and committed expiry (outcome=EXPIRED) to HTTP 409', async () => {
    mockSupabase();
    const token = await signToken(studentId);
    const body = {
      expectedRevision: 0,
      mutationId: 'mut-save-2',
      items: [
        { attemptQuestionId: aq1Id, selectedOptionId: opt1a, isMarked: false },
      ],
    };

    // 1. Stale revision -> 409 ATTEMPT_REVISION_CONFLICT
    rpcResponse = Response.json(
      { code: '55000', message: 'revision conflict' },
      { status: 400 },
    );
    const staleRes = await putAnswers(
      `/api/v1/attempts/${attemptId}/answers`,
      body,
      { token },
    );
    expect(staleRes.status).toBe(409);
    expect(staleRes.headers.get('Content-Type')).toContain(
      'application/problem+json',
    );
    expect(staleRes.headers.get('Cache-Control')).toBe('no-store');
    expect(problemDetailsSchema.parse(await staleRes.json()).code).toBe(
      'ATTEMPT_REVISION_CONFLICT',
    );

    // 2. Committed expiry (RPC returns normally with outcome='EXPIRED') -> 409 ATTEMPT_EXPIRED
    rpcResponse = Response.json([
      makeSavedRow({
        outcome: 'EXPIRED',
        status: 'EXPIRED',
        revision: 2,
        saved_count: 0,
        is_replay: false,
      }),
    ]);
    const expiredRes = await putAnswers(
      `/api/v1/attempts/${attemptId}/answers`,
      body,
      { token },
    );
    expect(expiredRes.status).toBe(409);
    expect(expiredRes.headers.get('Cache-Control')).toBe('no-store');
    expect(problemDetailsSchema.parse(await expiredRes.json()).code).toBe(
      'ATTEMPT_EXPIRED',
    );

    // 3. Mutation payload conflict -> 409 ATTEMPT_MUTATION_CONFLICT
    rpcResponse = Response.json(
      { code: '55000', message: 'mutation payload conflict' },
      { status: 400 },
    );
    const mutConflict = await putAnswers(
      `/api/v1/attempts/${attemptId}/answers`,
      body,
      { token },
    );
    expect(mutConflict.status).toBe(409);
    expect(problemDetailsSchema.parse(await mutConflict.json()).code).toBe(
      'ATTEMPT_MUTATION_CONFLICT',
    );

    // 4. Finalized attempt -> 409 ATTEMPT_ALREADY_FINALIZED
    rpcResponse = Response.json(
      { code: '55000', message: 'attempt already finalized' },
      { status: 400 },
    );
    const finalized = await putAnswers(
      `/api/v1/attempts/${attemptId}/answers`,
      body,
      { token },
    );
    expect(finalized.status).toBe(409);
    expect(problemDetailsSchema.parse(await finalized.json()).code).toBe(
      'ATTEMPT_ALREADY_FINALIZED',
    );
  });

  it('rejects 401, 403, 404, 400 (empty/duplicate/omitted selectedOptionId), 415, and fails closed 503', async () => {
    mockSupabase();
    const validItem = {
      attemptQuestionId: aq1Id,
      selectedOptionId: opt1a,
      isMarked: false,
    };

    expect(
      (
        await putAnswers(`/api/v1/attempts/${attemptId}/answers`, {
          expectedRevision: 0,
          mutationId: 'm1',
          items: [validItem],
        })
      ).status,
    ).toBe(401);

    const token = await signToken(studentId);
    for (const badBody of [
      { expectedRevision: -1, mutationId: 'm1', items: [validItem] },
      { expectedRevision: 2_147_483_648, mutationId: 'm1', items: [validItem] },
      { expectedRevision: 0, mutationId: '   ', items: [validItem] },
      { expectedRevision: 0, mutationId: 'm1', items: [] },
      {
        expectedRevision: 0,
        mutationId: 'm1',
        extra: true,
        items: [validItem],
      },
      {
        expectedRevision: 0,
        mutationId: 'm1',
        items: [{ attemptQuestionId: aq1Id, isMarked: true }],
      },
      {
        expectedRevision: 0,
        mutationId: 'm1',
        items: [{ ...validItem, timeSpentSeconds: null }],
      },
      {
        expectedRevision: 0,
        mutationId: 'm1',
        items: [
          validItem,
          {
            ...validItem,
            attemptQuestionId: aq1Id.toUpperCase(),
          },
        ],
      },
    ]) {
      const bad = await putAnswers(
        `/api/v1/attempts/${attemptId}/answers`,
        badBody,
        { token },
      );
      expect(bad.status).toBe(400);
      expect(problemDetailsSchema.parse(await bad.json()).code).toBe(
        'INVALID_ATTEMPT_INPUT',
      );
    }

    const badMedia = await putAnswers(
      `/api/v1/attempts/${attemptId}/answers`,
      { expectedRevision: 0, mutationId: 'm1', items: [validItem] },
      { token, contentType: 'text/plain' },
    );
    expect(badMedia.status).toBe(415);

    rpcResponse = Response.json(
      { code: 'P0002', message: 'attempt not found' },
      { status: 400 },
    );
    expect(
      (
        await putAnswers(
          `/api/v1/attempts/${attemptId}/answers`,
          { expectedRevision: 0, mutationId: 'm1', items: [validItem] },
          { token },
        )
      ).status,
    ).toBe(404);

    rpcResponse = Response.json(
      { code: '42501', message: 'assigned role required' },
      { status: 400 },
    );
    expect(
      (
        await putAnswers(
          `/api/v1/attempts/${attemptId}/answers`,
          { expectedRevision: 0, mutationId: 'm1', items: [validItem] },
          { token },
        )
      ).status,
    ).toBe(403);

    expect(
      (
        await putAnswers(
          '/api/v1/attempts/not-a-uuid/answers',
          { expectedRevision: 0, mutationId: 'm1', items: [validItem] },
          { token },
        )
      ).status,
    ).toBe(400);

    rpcResponse = Response.json([]);
    expect(
      (
        await putAnswers(
          `/api/v1/attempts/${attemptId}/answers`,
          { expectedRevision: 0, mutationId: 'm1', items: [validItem] },
          { token },
        )
      ).status,
    ).toBe(503);

    rpcResponse = Response.json([
      { ...makeSavedRow(), leaked_field: 'secret' },
    ]);
    const leaky = await putAnswers(
      `/api/v1/attempts/${attemptId}/answers`,
      { expectedRevision: 0, mutationId: 'm1', items: [validItem] },
      { token },
    );
    expect(leaky.status).toBe(503);
    expect(problemDetailsSchema.parse(await leaky.json()).code).toBe(
      'ATTEMPTS_UNAVAILABLE',
    );
  });

  it('documents PUT /api/v1/attempts/{attemptId}/answers in OpenAPI', async () => {
    const res = await app.request('/api/v1/openapi.json');
    expect(res.status).toBe(200);
    const doc = (await res.json()) as {
      paths: Record<
        string,
        {
          put?: {
            security?: unknown[];
            requestBody?: unknown;
            responses?: Record<string, unknown>;
          };
        }
      >;
    };
    const putOp = doc.paths['/api/v1/attempts/{attemptId}/answers']?.put;
    expect(putOp?.security).toEqual([{ bearerAuth: [] }]);
    expect(putOp?.requestBody).toBeTruthy();
    for (const code of [
      '200',
      '400',
      '401',
      '403',
      '404',
      '409',
      '415',
      '503',
    ]) {
      expect(putOp?.responses?.[code]).toBeTruthy();
    }
  });
});
