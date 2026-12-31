import {
  problemDetailsSchema,
  submitAttemptResponseSchema,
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
import { computeSubmitPayloadHash } from './modules/assessment/attempt-store';

const studentId = '00000000-0000-4000-8000-000000000001';
const attemptId = '00000000-0000-4000-8000-000000375001';

describe('T037.5 POST /api/v1/attempts/{attemptId}/submit', () => {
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
          kid: 'test-key-attempt-submit',
          alg: 'ES256',
          use: 'sig',
        },
      ],
    };
  });

  function makeSubmitRow(overrides: Record<string, unknown> = {}) {
    return {
      attempt_id: attemptId,
      status: 'GRADED',
      raw_score: '820.00',
      max_score: '1200.00',
      correct_count: 82,
      wrong_count: 28,
      blank_count: 10,
      submitted_at: '2026-12-31T08:30:00.000Z',
      finalized_at: '2026-12-31T08:30:00.000Z',
      server_now: '2026-12-31T08:30:00.000Z',
      revision: 4,
      is_replay: false,
      ...overrides,
    };
  }

  beforeEach(() => {
    project = `https://sb-${crypto.randomUUID()}.supabase.co`;
    lastRpcCall = null;
    rpcResponse = Response.json([makeSubmitRow()]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function signToken(userId: string) {
    return new SignJWT({ sub: userId, role: 'authenticated' })
      .setProtectedHeader({ alg: 'ES256', kid: 'test-key-attempt-submit' })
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
      if (url.endsWith('/rest/v1/rpc/submit_attempt')) {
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

  function postSubmit(
    path: string,
    options: { token?: string; idempotencyKey?: string } = {},
  ) {
    const headers: Record<string, string> = {};
    if (options.token) headers.Authorization = `Bearer ${options.token}`;
    if (options.idempotencyKey !== undefined) {
      headers['Idempotency-Key'] = options.idempotencyKey;
    }
    return app.request(
      path,
      { method: 'POST', headers },
      {
        SUPABASE_URL: project,
        SUPABASE_PUBLISHABLE_KEY: 'publishable-test-key',
      },
    );
  }

  it('submits and grades an attempt (200) with canonical SHA-256 hash and supports idempotent replay', async () => {
    mockSupabase();
    const token = await signToken(studentId);
    const res = await postSubmit(`/api/v1/attempts/${attemptId}/submit`, {
      token,
      idempotencyKey: '  submit-key-1  ',
    });

    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('X-Request-Id')).toBeTruthy();

    const parsed = submitAttemptResponseSchema.parse(await res.json());
    expect(parsed).toEqual({
      attemptId,
      status: 'GRADED',
      rawScore: 820,
      maxScore: 1200,
      correctCount: 82,
      wrongCount: 28,
      blankCount: 10,
      submittedAt: '2026-12-31T08:30:00.000Z',
      finalizedAt: '2026-12-31T08:30:00.000Z',
      serverNow: '2026-12-31T08:30:00.000Z',
      revision: 4,
      isReplay: false,
    });

    const expectedHash = await computeSubmitPayloadHash(
      attemptId.toUpperCase(),
    );
    expect(lastRpcCall?.auth).toBe(`Bearer ${token}`);
    expect(lastRpcCall?.body).toEqual({
      p_attempt_id: attemptId,
      p_mutation_id: 'submit-key-1',
      p_payload_hash: expectedHash,
    });

    rpcResponse = Response.json([makeSubmitRow({ is_replay: true })]);
    const replay = await postSubmit(
      `/api/v1/attempts/${attemptId.toUpperCase()}/submit`,
      { token, idempotencyKey: 'submit-key-1' },
    );
    expect(replay.status).toBe(200);
    expect(lastRpcCall?.body.p_payload_hash).toBe(expectedHash);
    expect(
      submitAttemptResponseSchema.parse(await replay.json()).isReplay,
    ).toBe(true);
  });

  it('omits mutation arguments without Idempotency-Key and preserves EXPIRED status', async () => {
    mockSupabase();
    const token = await signToken(studentId);
    rpcResponse = Response.json([
      makeSubmitRow({
        status: 'EXPIRED',
        raw_score: 0,
        max_score: 10,
        correct_count: 0,
        wrong_count: 0,
        blank_count: 10,
      }),
    ]);

    const res = await postSubmit(`/api/v1/attempts/${attemptId}/submit`, {
      token,
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(lastRpcCall?.body).toEqual({ p_attempt_id: attemptId });

    const parsed = submitAttemptResponseSchema.parse(await res.json());
    expect(parsed.status).toBe('EXPIRED');
    expect(parsed.rawScore).toBe(0);
    expect(parsed.maxScore).toBe(10);

    // Unreleased score (scheduled score_release_at in future) returns all 4 null.
    rpcResponse = Response.json([
      makeSubmitRow({
        status: 'GRADED',
        raw_score: null,
        max_score: 10,
        correct_count: null,
        wrong_count: null,
        blank_count: null,
      }),
    ]);
    const deferred = await postSubmit(`/api/v1/attempts/${attemptId}/submit`, {
      token,
    });
    expect(deferred.status).toBe(200);
    const parsedDeferred = submitAttemptResponseSchema.parse(
      await deferred.json(),
    );
    expect(parsedDeferred.rawScore).toBeNull();
    expect(parsedDeferred.correctCount).toBeNull();
    expect(parsedDeferred.wrongCount).toBeNull();
    expect(parsedDeferred.blankCount).toBeNull();

    // Partial null fails closed to 503.
    rpcResponse = Response.json([
      makeSubmitRow({
        raw_score: null,
        correct_count: 1,
        wrong_count: 0,
        blank_count: 0,
      }),
    ]);
    const partialNull = await postSubmit(
      `/api/v1/attempts/${attemptId}/submit`,
      { token },
    );
    expect(partialNull.status).toBe(503);
  });

  it('maps 401, 403, 404, 400, 409 conflicts, and fails closed 503 on integrity errors or leaked fields', async () => {
    mockSupabase();

    expect(
      (await postSubmit(`/api/v1/attempts/${attemptId}/submit`)).status,
    ).toBe(401);

    const token = await signToken(studentId);

    const badUuid = await postSubmit('/api/v1/attempts/not-a-uuid/submit', {
      token,
    });
    expect(badUuid.status).toBe(400);
    expect(problemDetailsSchema.parse(await badUuid.json()).code).toBe(
      'INVALID_ATTEMPT_INPUT',
    );

    for (const badKey of ['   ', 'k'.repeat(129)]) {
      const badHeader = await postSubmit(
        `/api/v1/attempts/${attemptId}/submit`,
        { token, idempotencyKey: badKey },
      );
      expect(badHeader.status).toBe(400);
      expect(problemDetailsSchema.parse(await badHeader.json()).code).toBe(
        'INVALID_ATTEMPT_INPUT',
      );
    }

    rpcResponse = Response.json(
      { code: '42501', message: 'assigned role required' },
      { status: 400 },
    );
    expect(
      (await postSubmit(`/api/v1/attempts/${attemptId}/submit`, { token }))
        .status,
    ).toBe(403);

    rpcResponse = Response.json(
      { code: 'P0002', message: 'attempt not found' },
      { status: 400 },
    );
    expect(
      (await postSubmit(`/api/v1/attempts/${attemptId}/submit`, { token }))
        .status,
    ).toBe(404);

    rpcResponse = Response.json(
      { code: '55000', message: 'mutation payload conflict' },
      { status: 400 },
    );
    const conflict = await postSubmit(`/api/v1/attempts/${attemptId}/submit`, {
      token,
      idempotencyKey: 'submit-key-conflict',
    });
    expect(conflict.status).toBe(409);
    expect(conflict.headers.get('Content-Type')).toContain(
      'application/problem+json',
    );
    expect(conflict.headers.get('Cache-Control')).toBe('no-store');
    expect(problemDetailsSchema.parse(await conflict.json()).code).toBe(
      'ATTEMPT_MUTATION_CONFLICT',
    );

    for (const message of [
      'attempt has no questions',
      'question answer key missing',
      'invalid selected option',
    ]) {
      rpcResponse = Response.json({ code: '55000', message }, { status: 400 });
      const res = await postSubmit(`/api/v1/attempts/${attemptId}/submit`, {
        token,
      });
      expect(res.status).toBe(503);
      expect(problemDetailsSchema.parse(await res.json()).code).toBe(
        'ATTEMPTS_UNAVAILABLE',
      );
    }

    rpcResponse = Response.json([]);
    expect(
      (await postSubmit(`/api/v1/attempts/${attemptId}/submit`, { token }))
        .status,
    ).toBe(503);

    rpcResponse = Response.json([{ ...makeSubmitRow(), raw_score: '-1.00' }]);
    expect(
      (await postSubmit(`/api/v1/attempts/${attemptId}/submit`, { token }))
        .status,
    ).toBe(503);

    rpcResponse = Response.json([
      { ...makeSubmitRow(), correct_option_id: studentId },
    ]);
    const leaky = await postSubmit(`/api/v1/attempts/${attemptId}/submit`, {
      token,
    });
    expect(leaky.status).toBe(503);
    expect(problemDetailsSchema.parse(await leaky.json()).code).toBe(
      'ATTEMPTS_UNAVAILABLE',
    );

    const missingBindings = await app.request(
      `/api/v1/attempts/${attemptId}/submit`,
      { method: 'POST', headers: { Authorization: `Bearer ${token}` } },
      { SUPABASE_URL: project },
    );
    expect(missingBindings.status).toBe(503);
    expect(problemDetailsSchema.parse(await missingBindings.json()).code).toBe(
      'ATTEMPTS_UNAVAILABLE',
    );
  });

  it('documents POST /api/v1/attempts/{attemptId}/submit in OpenAPI', async () => {
    const res = await app.request('/api/v1/openapi.json');
    expect(res.status).toBe(200);
    const doc = (await res.json()) as {
      paths: Record<
        string,
        {
          post?: {
            security?: unknown[];
            responses?: Record<string, unknown>;
          };
        }
      >;
    };
    const postOp = doc.paths['/api/v1/attempts/{attemptId}/submit']?.post;
    expect(postOp?.security).toEqual([{ bearerAuth: [] }]);
    for (const code of ['200', '400', '401', '403', '404', '409', '503']) {
      expect(postOp?.responses?.[code]).toBeTruthy();
    }
  });
});
