import {
  problemDetailsSchema,
  resolveAttemptRpcError,
  startAttemptResponseSchema,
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
import { computeStartPayloadHash } from './modules/assessment/attempt-store';

const studentId = '00000000-0000-4000-8000-000000000001';
const teacherId = '00000000-0000-4000-8000-000000000003';
const examId = '00000000-0000-4000-8000-000000310001';
const versionId = '00000000-0000-4000-8000-000000310101';
const eq1Id = '00000000-0000-4000-8000-000000311001';
const eq2Id = '00000000-0000-4000-8000-000000311002';
const opt1a = '00000000-0000-4000-8000-000000303001';
const opt1b = '00000000-0000-4000-8000-000000303002';
const opt2a = '00000000-0000-4000-8000-000000303003';
const opt2b = '00000000-0000-4000-8000-000000303004';
const attemptId = '00000000-0000-4000-8000-000000325001';

describe('T032.5 start attempt API with Idempotency-Key', () => {
  let key: Awaited<ReturnType<typeof generateKeyPair>>;
  let jwks: { keys: unknown[] };
  let project: string;
  let seedRpcResponse: Response;
  let startRpcCalls: Array<{
    auth: string | null;
    body: Record<string, unknown>;
  }>;
  let attemptsByKey: Map<
    string,
    { hash: string; row: Record<string, unknown> }
  >;

  beforeAll(async () => {
    key = await generateKeyPair('ES256');
    jwks = {
      keys: [
        {
          ...(await exportJWK(key.publicKey)),
          kid: 'test-key-attempt-start',
          alg: 'ES256',
          use: 'sig',
        },
      ],
    };
  });

  beforeEach(() => {
    project = `https://as-${crypto.randomUUID()}.supabase.co`;
    startRpcCalls = [];
    attemptsByKey = new Map();
    seedRpcResponse = Response.json({
      exam_version_id: versionId,
      sections: [
        {
          sort_order: 1,
          questions: [
            {
              exam_question_id: eq1Id,
              group_version_id: null,
              option_ids: [opt1a, opt1b],
            },
            {
              exam_question_id: eq2Id,
              group_version_id: null,
              option_ids: [opt2a, opt2b],
            },
          ],
        },
      ],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function signToken(userId: string) {
    return new SignJWT({ sub: userId, role: 'authenticated' })
      .setProtectedHeader({ alg: 'ES256', kid: 'test-key-attempt-start' })
      .setIssuer(`${project}/auth/v1`)
      .setAudience('authenticated')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(key.privateKey);
  }

  function makeRow(overrides: Record<string, unknown> = {}) {
    return {
      attempt_id: attemptId,
      exam_id: examId,
      exam_version_id: versionId,
      mode: 'EXAM',
      status: 'IN_PROGRESS',
      started_at: '2026-12-30T00:00:00.000Z',
      expires_at: '2026-12-30T00:45:00.000Z',
      server_now: '2026-12-30T00:00:00.000Z',
      max_score: '20.00',
      revision: 0,
      question_count: 2,
      is_replay: false,
      ...overrides,
    };
  }

  function mockSupabase(
    customStartHandler?: (
      body: Record<string, unknown>,
      headers: Headers,
    ) => Response,
  ) {
    vi.restoreAllMocks();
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
      if (url.endsWith('/rest/v1/rpc/get_attempt_shuffle_seed')) {
        return seedRpcResponse.clone();
      }
      if (url.endsWith('/rest/v1/rpc/start_attempt')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<
          string,
          unknown
        >;
        startRpcCalls.push({ auth: headers.get('Authorization'), body });

        if (customStartHandler) {
          return customStartHandler(body, headers);
        }

        const keyVal =
          typeof body.p_start_key === 'string' ? body.p_start_key : null;
        const hashVal =
          typeof body.p_start_payload_hash === 'string'
            ? body.p_start_payload_hash
            : null;

        if (keyVal !== null && hashVal !== null) {
          const existing = attemptsByKey.get(keyVal);
          if (existing) {
            if (existing.hash !== hashVal) {
              return Response.json(
                { code: '55000', message: 'idempotency key conflict' },
                { status: 400 },
              );
            }
            return Response.json([
              {
                ...existing.row,
                server_now: '2026-12-30T00:00:05.000Z',
                is_replay: true,
              },
            ]);
          }
          const created = makeRow({
            mode: body.p_mode ?? 'EXAM',
            is_replay: false,
          });
          attemptsByKey.set(keyVal, { hash: hashVal, row: created });
          return Response.json([created]);
        }

        return Response.json([
          makeRow({ mode: body.p_mode ?? 'EXAM', is_replay: false }),
        ]);
      }
      return new Response('unexpected', { status: 500 });
    });
  }

  function postStart(
    body: unknown,
    options: {
      token?: string;
      idempotencyKey?: string;
      idempotencyHeaderName?: string;
      rawBody?: string;
      contentType?: string;
    } = {},
  ) {
    const headers: Record<string, string> = {};
    if (options.contentType !== undefined) {
      headers['Content-Type'] = options.contentType;
    } else {
      headers['Content-Type'] = 'application/json';
    }
    if (options.token) headers.Authorization = `Bearer ${options.token}`;
    if (options.idempotencyKey !== undefined) {
      headers[options.idempotencyHeaderName ?? 'Idempotency-Key'] =
        options.idempotencyKey;
    }
    return app.request(
      '/api/v1/attempts',
      {
        method: 'POST',
        headers,
        body: options.rawBody ?? JSON.stringify(body),
      },
      {
        SUPABASE_URL: project,
        SUPABASE_PUBLISHABLE_KEY: 'publishable-test-key',
      },
    );
  }

  it('creates a new attempt (201) with shuffled snapshot order, replays (200) on same key+payload, and rejects changed payload (409)', async () => {
    mockSupabase();
    const token = await signToken(studentId);
    const idempotencyKey = 'req-start-001';

    // 1. New attempt -> 201
    const first = await postStart(
      { examId, mode: 'EXAM' },
      { token, idempotencyKey },
    );
    expect(first.status).toBe(201);
    expect(first.headers.get('Cache-Control')).toBe('no-store');
    expect(first.headers.get('X-Request-Id')).toBeTruthy();

    const firstBody = startAttemptResponseSchema.parse(await first.json());
    expect(firstBody.attemptId).toBe(attemptId);
    expect(firstBody.isReplay).toBe(false);
    expect(firstBody.maxScore).toBe(20);
    expect(firstBody.questionCount).toBe(2);

    const expectedHash = await computeStartPayloadHash({
      examId,
      examVersionId: null,
      mode: 'EXAM',
    });
    expect(startRpcCalls[0]?.auth).toBe(`Bearer ${token}`);
    expect(startRpcCalls[0]?.body.p_start_key).toBe(idempotencyKey);
    expect(startRpcCalls[0]?.body.p_start_payload_hash).toBe(expectedHash);

    const snapshotOrder = startRpcCalls[0]?.body.p_snapshot_order as Array<{
      exam_question_id: string;
      option_order: string[];
    }>;
    expect(snapshotOrder).toHaveLength(2);
    expect(snapshotOrder.map((q) => q.exam_question_id).sort()).toEqual(
      [eq1Id, eq2Id].sort(),
    );

    // 2. Replay with lowercase header, padded whitespace, and uppercase UUID -> 200 same attemptId
    const second = await postStart(
      { examId: examId.toUpperCase(), mode: 'EXAM' },
      {
        token,
        idempotencyKey: `  ${idempotencyKey}  `,
        idempotencyHeaderName: 'idempotency-key',
      },
    );
    expect(second.status).toBe(200);
    expect(second.headers.get('Cache-Control')).toBe('no-store');
    const secondBody = startAttemptResponseSchema.parse(await second.json());
    expect(secondBody.attemptId).toBe(firstBody.attemptId);
    expect(secondBody.isReplay).toBe(true);
    expect(secondBody.serverNow).toBe('2026-12-30T00:00:05.000Z');
    expect(attemptsByKey.size).toBe(1);

    // 3. Same key with uppercase header and explicit examVersionId -> 409 conflict
    const conflictVersion = await postStart(
      { examId, examVersionId: versionId, mode: 'EXAM' },
      {
        token,
        idempotencyKey,
        idempotencyHeaderName: 'IDEMPOTENCY-KEY',
      },
    );
    expect(conflictVersion.status).toBe(409);
    expect(conflictVersion.headers.get('Content-Type')).toContain(
      'application/problem+json',
    );
    expect(conflictVersion.headers.get('Cache-Control')).toBe('no-store');
    const conflictBody = problemDetailsSchema.parse(
      await conflictVersion.json(),
    );
    expect(conflictBody.code).toBe('ATTEMPT_IDEMPOTENCY_CONFLICT');
    expect(conflictBody.requestId).toBe(
      conflictVersion.headers.get('X-Request-Id'),
    );
    expect(attemptsByKey.size).toBe(1);
  });

  it('replays successfully (200) when exam is archived or seed RPC errors, including null exam_id/exam_version_id', async () => {
    mockSupabase();
    const token = await signToken(studentId);
    const idempotencyKey = 'req-archived-after-start';

    const first = await postStart(
      { examId, mode: 'EXAM' },
      { token, idempotencyKey },
    );
    expect(first.status).toBe(201);

    seedRpcResponse = Response.json(
      { code: 'P0002', message: 'exam not found' },
      { status: 400 },
    );
    const replay = await postStart(
      { examId, mode: 'EXAM' },
      { token, idempotencyKey },
    );
    expect(replay.status).toBe(200);
    const replayBody = startAttemptResponseSchema.parse(await replay.json());
    expect(replayBody.attemptId).toBe(attemptId);
    expect(replayBody.isReplay).toBe(true);
    expect(startRpcCalls[1]?.body.p_snapshot_order).toBeUndefined();

    mockSupabase(() =>
      Response.json([
        makeRow({ exam_id: null, exam_version_id: null, is_replay: true }),
      ]),
    );
    const nullExamReplay = await postStart(
      { examId, mode: 'EXAM' },
      { token, idempotencyKey: 'req-null-exam' },
    );
    expect(nullExamReplay.status).toBe(200);
    const nullBody = startAttemptResponseSchema.parse(
      await nullExamReplay.json(),
    );
    expect(nullBody.examId).toBeNull();
    expect(nullBody.examVersionId).toBeNull();
  });

  it('keeps Teacher/Admin anti-enumeration uniform (404) for draft exams with and without Idempotency-Key', async () => {
    const teacherToken = await signToken(teacherId);
    seedRpcResponse = Response.json(
      { code: 'P0002', message: 'exam not found' },
      { status: 400 },
    );

    mockSupabase(() =>
      Response.json(
        { code: 'P0002', message: 'exam not found' },
        { status: 400 },
      ),
    );
    const withoutKey = await postStart({ examId }, { token: teacherToken });
    expect(withoutKey.status).toBe(404);
    expect(problemDetailsSchema.parse(await withoutKey.json()).code).toBe(
      'ATTEMPT_EXAM_NOT_FOUND',
    );

    const withKey = await postStart(
      { examId },
      { token: teacherToken, idempotencyKey: 'teacher-draft-key' },
    );
    expect(withKey.status).toBe(404);
    expect(problemDetailsSchema.parse(await withKey.json()).code).toBe(
      'ATTEMPT_EXAM_NOT_FOUND',
    );
  });

  it('supports untimed attempt (null expiresAt) without Idempotency-Key', async () => {
    mockSupabase(() =>
      Response.json([makeRow({ expires_at: null, is_replay: false })]),
    );
    const token = await signToken(studentId);
    const res = await postStart({ examId }, { token });
    expect(res.status).toBe(201);
    const body = startAttemptResponseSchema.parse(await res.json());
    expect(body.expiresAt).toBeNull();
    expect(body.mode).toBe('EXAM');
    expect(startRpcCalls[0]?.body.p_start_key).toBeUndefined();
    expect(startRpcCalls[0]?.body.p_start_payload_hash).toBeUndefined();
  });

  it('rejects unauthenticated (401), roleless (403), invalid inputs (400), malformed JSON (400), and wrong Content-Type (415)', async () => {
    mockSupabase();
    expect((await postStart({ examId })).status).toBe(401);

    const token = await signToken(studentId);
    for (const [body, keyHeader] of [
      [{ examId: 'not-a-uuid' }, undefined],
      [{ examId, mode: 'BOGUS' }, undefined],
      [{ examId, extraField: true }, undefined],
      [{ examId }, ''],
      [{ examId }, '   '],
      [{ examId }, 'k'.repeat(129)],
    ] as const) {
      const res = await postStart(body, { token, idempotencyKey: keyHeader });
      expect(res.status).toBe(400);
      expect(res.headers.get('Content-Type')).toContain(
        'application/problem+json',
      );
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      expect(problemDetailsSchema.parse(await res.json()).code).toBe(
        'INVALID_ATTEMPT_INPUT',
      );
    }

    const badJson = await postStart(null, {
      token,
      rawBody: '{not valid json',
    });
    expect(badJson.status).toBe(400);
    expect(problemDetailsSchema.parse(await badJson.json()).code).toBe(
      'INVALID_ATTEMPT_INPUT',
    );

    const badMedia = await postStart(null, {
      token,
      rawBody: 'plain text',
      contentType: 'text/plain',
    });
    expect(badMedia.status).toBe(415);
    expect(badMedia.headers.get('Content-Type')).toContain(
      'application/problem+json',
    );
    expect(badMedia.headers.get('Cache-Control')).toBe('no-store');
    expect(problemDetailsSchema.parse(await badMedia.json()).code).toBe(
      'UNSUPPORTED_MEDIA_TYPE',
    );

    seedRpcResponse = Response.json(
      { code: '42501', message: 'assigned role required' },
      { status: 400 },
    );
    mockSupabase(() =>
      Response.json(
        { code: '42501', message: 'assigned role required' },
        { status: 400 },
      ),
    );
    const forbidden = await postStart({ examId }, { token });
    expect(forbidden.status).toBe(403);
    expect(problemDetailsSchema.parse(await forbidden.json()).code).toBe(
      'ATTEMPT_FORBIDDEN',
    );
  });

  it('maps RPC errors and handles missing env / network failures safely (503)', async () => {
    expect(
      resolveAttemptRpcError({
        code: '55000',
        message: 'exam contains unpublished question version',
      }),
    ).toBe('ATTEMPT_EXAM_NOT_READY');
    expect(
      resolveAttemptRpcError({
        code: '55000',
        message: 'exam contains unpublished question group version',
      }),
    ).toBe('ATTEMPT_EXAM_NOT_READY');
    expect(
      resolveAttemptRpcError({ code: '55000', message: 'unexpected state' }),
    ).toBe('ATTEMPT_CONFLICT');
    expect(resolveAttemptRpcError({ code: '22023', message: 'bad' })).toBe(
      'invalid',
    );
    expect(resolveAttemptRpcError({ code: '22P02', message: 'bad' })).toBe(
      'invalid',
    );

    const token = await signToken(studentId);
    mockSupabase(() =>
      Response.json(
        { code: '55000', message: 'exam version has no questions' },
        { status: 400 },
      ),
    );
    const notReady = await postStart({ examId }, { token });
    expect(notReady.status).toBe(409);
    expect(problemDetailsSchema.parse(await notReady.json()).code).toBe(
      'ATTEMPT_EXAM_NOT_READY',
    );

    mockSupabase(() =>
      Response.json([{ ...makeRow(), leaked_field: 'secret' }]),
    );
    const leaky = await postStart({ examId }, { token });
    expect(leaky.status).toBe(503);
    expect(problemDetailsSchema.parse(await leaky.json()).code).toBe(
      'ATTEMPTS_UNAVAILABLE',
    );

    vi.restoreAllMocks();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/auth/v1/.well-known/jwks.json')) {
        return Response.json(jwks);
      }
      throw new Error('network boom');
    });
    const networkFail = await postStart({ examId }, { token });
    expect(networkFail.status).toBe(503);
    expect(problemDetailsSchema.parse(await networkFail.json()).code).toBe(
      'ATTEMPTS_UNAVAILABLE',
    );

    const noEnvRes = await app.request(
      '/api/v1/attempts',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ examId }),
      },
      {
        SUPABASE_URL: '',
        SUPABASE_PUBLISHABLE_KEY: '',
      },
    );
    // Missing SUPABASE_URL causes requireBearer to return 503 cleanly.
    expect(noEnvRes.status).toBe(503);
  });

  it('documents POST /api/v1/attempts and 415 response in OpenAPI', async () => {
    const res = await app.request('/api/v1/openapi.json');
    expect(res.status).toBe(200);
    const doc = (await res.json()) as {
      paths: Record<string, { post?: { responses?: Record<string, unknown> } }>;
    };
    expect(
      doc.paths['/api/v1/attempts']?.post?.responses?.['200'],
    ).toBeTruthy();
    expect(
      doc.paths['/api/v1/attempts']?.post?.responses?.['201'],
    ).toBeTruthy();
    expect(
      doc.paths['/api/v1/attempts']?.post?.responses?.['415'],
    ).toBeTruthy();
  });
});
