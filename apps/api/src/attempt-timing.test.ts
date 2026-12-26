import {
  attemptTimingSchema,
  problemDetailsSchema,
  startAttemptResponseSchema,
  studentAttemptPayloadSchema,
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

const studentId = '00000000-0000-4000-8000-000000000001';
const attemptId = '00000000-0000-4000-8000-000000341001';
const examId = '00000000-0000-4000-8000-000000310001';
const versionId = '00000000-0000-4000-8000-000000310101';
const eq1Id = '00000000-0000-4000-8000-000000311001';
const opt1a = '00000000-0000-4000-8000-000000303001';
const opt1b = '00000000-0000-4000-8000-000000303002';

const STARTED_AT = '2026-12-30T08:00:00.000Z';
const EXPIRES_AT = '2026-12-30T08:45:00.000Z';
const REPLAY_SERVER_NOW = '2026-12-30T08:02:15.000Z';
const RELOAD_SERVER_NOW = '2026-12-30T08:12:30.000Z';
const EXPIRED_SERVER_NOW = '2026-12-30T08:46:00.000Z';

describe('T034.1 attempt serverNow and expiresAt timing contract', () => {
  let key: Awaited<ReturnType<typeof generateKeyPair>>;
  let jwks: { keys: unknown[] };
  let project: string;
  let startRpcResponse: Response;
  let payloadRpcResponse: Response;

  beforeAll(async () => {
    key = await generateKeyPair('ES256');
    jwks = {
      keys: [
        {
          ...(await exportJWK(key.publicKey)),
          kid: 'test-key-attempt-timing',
          alg: 'ES256',
          use: 'sig',
        },
      ],
    };
  });

  function makeStartRow(overrides: Record<string, unknown> = {}) {
    return {
      attempt_id: attemptId,
      exam_id: examId,
      exam_version_id: versionId,
      mode: 'EXAM',
      status: 'IN_PROGRESS',
      started_at: STARTED_AT,
      expires_at: EXPIRES_AT,
      server_now: STARTED_AT,
      max_score: '10.00',
      revision: 0,
      question_count: 1,
      is_replay: false,
      ...overrides,
    };
  }

  function makePayloadRow(overrides: Record<string, unknown> = {}) {
    return {
      attempt_id: attemptId,
      exam_id: examId,
      exam_title: 'Đề thi thử mẫu',
      exam_version_id: versionId,
      mode: 'EXAM',
      status: 'IN_PROGRESS',
      started_at: STARTED_AT,
      expires_at: EXPIRES_AT,
      server_now: RELOAD_SERVER_NOW,
      max_score: 10,
      revision: 0,
      question_count: 1,
      questions: [
        {
          attempt_question_id: '00000000-0000-4000-8000-000000341101',
          sort_order: 1,
          points: 10,
          subject_code: 'math',
          subject_name: 'Toán',
          content: '2 + 2 = ?',
          difficulty: 'easy',
          estimated_seconds: 60,
          group_version_id: null,
          group_title: null,
          group_content: null,
          options: [
            { id: opt1a, content: '4' },
            { id: opt1b, content: '5' },
          ],
          selected_option_id: null,
          is_marked: false,
          time_spent_seconds: 0,
          answered_at: null,
        },
      ],
      ...overrides,
    };
  }

  beforeEach(() => {
    project = `https://at-${crypto.randomUUID()}.supabase.co`;
    startRpcResponse = Response.json([makeStartRow()]);
    payloadRpcResponse = Response.json(makePayloadRow());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function signToken(userId: string) {
    return new SignJWT({ sub: userId, role: 'authenticated' })
      .setProtectedHeader({ alg: 'ES256', kid: 'test-key-attempt-timing' })
      .setIssuer(`${project}/auth/v1`)
      .setAudience('authenticated')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(key.privateKey);
  }

  function mockSupabase() {
    vi.restoreAllMocks();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;

      if (url.endsWith('/auth/v1/.well-known/jwks.json')) {
        return Response.json(jwks);
      }
      if (url.endsWith('/rest/v1/rpc/get_attempt_shuffle_seed')) {
        return Response.json({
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
              ],
            },
          ],
        });
      }
      if (url.endsWith('/rest/v1/rpc/start_attempt')) {
        return startRpcResponse.clone();
      }
      if (url.endsWith('/rest/v1/rpc/get_attempt_payload')) {
        return payloadRpcResponse.clone();
      }
      return new Response('unexpected', { status: 500 });
    });
  }

  function request(
    path: string,
    init: { method: 'GET' | 'POST'; token?: string; body?: unknown },
  ) {
    const headers: Record<string, string> = {};
    if (init.token) headers.Authorization = `Bearer ${init.token}`;
    if (init.method === 'POST') headers['Content-Type'] = 'application/json';
    return app.request(
      path,
      {
        method: init.method,
        headers,
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      },
      {
        SUPABASE_URL: project,
        SUPABASE_PUBLISHABLE_KEY: 'publishable-test-key',
      },
    );
  }

  it('returns consistent serverNow and expiresAt across start (201), replay (200), and reload (200)', async () => {
    mockSupabase();
    const token = await signToken(studentId);

    const startRes = await request('/api/v1/attempts', {
      method: 'POST',
      token,
      body: { examId, mode: 'EXAM' },
    });
    expect(startRes.status).toBe(201);
    expect(startRes.headers.get('Cache-Control')).toBe('no-store');
    const started = startAttemptResponseSchema.parse(await startRes.json());
    expect(
      attemptTimingSchema.parse({
        startedAt: started.startedAt,
        expiresAt: started.expiresAt,
        serverNow: started.serverNow,
      }),
    ).toEqual({
      startedAt: STARTED_AT,
      expiresAt: EXPIRES_AT,
      serverNow: STARTED_AT,
    });
    expect(started.expiresAt).not.toBeNull();
    expect(
      Date.parse(started.expiresAt ?? '') - Date.parse(started.startedAt),
    ).toBe(45 * 60 * 1000);

    startRpcResponse = Response.json([
      makeStartRow({ server_now: REPLAY_SERVER_NOW, is_replay: true }),
    ]);
    const replayRes = await request('/api/v1/attempts', {
      method: 'POST',
      token,
      body: { examId, mode: 'EXAM' },
    });
    expect(replayRes.status).toBe(200);
    expect(replayRes.headers.get('Cache-Control')).toBe('no-store');
    const replayed = startAttemptResponseSchema.parse(await replayRes.json());
    expect(replayed.startedAt).toBe(STARTED_AT);
    expect(replayed.expiresAt).toBe(EXPIRES_AT);
    expect(replayed.serverNow).toBe(REPLAY_SERVER_NOW);

    const reloadRes = await request(`/api/v1/attempts/${attemptId}`, {
      method: 'GET',
      token,
    });
    expect(reloadRes.status).toBe(200);
    expect(reloadRes.headers.get('Cache-Control')).toBe('no-store');
    const reloaded = studentAttemptPayloadSchema.parse(await reloadRes.json());
    expect(reloaded.startedAt).toBe(STARTED_AT);
    expect(reloaded.expiresAt).toBe(EXPIRES_AT);
    expect(reloaded.serverNow).toBe(RELOAD_SERVER_NOW);
  });

  it('preserves null expiresAt for untimed attempts and exact timestamps for expired reloads', async () => {
    mockSupabase();
    const token = await signToken(studentId);

    startRpcResponse = Response.json([makeStartRow({ expires_at: null })]);
    const untimedStart = await request('/api/v1/attempts', {
      method: 'POST',
      token,
      body: { examId, mode: 'TOPIC_PRACTICE' },
    });
    expect(untimedStart.status).toBe(201);
    const untimedStartBody = startAttemptResponseSchema.parse(
      await untimedStart.json(),
    );
    expect(untimedStartBody.expiresAt).toBeNull();
    expect(untimedStartBody.serverNow).toBe(STARTED_AT);

    payloadRpcResponse = Response.json(
      makePayloadRow({ expires_at: null, server_now: RELOAD_SERVER_NOW }),
    );
    const untimedReload = await request(`/api/v1/attempts/${attemptId}`, {
      method: 'GET',
      token,
    });
    expect(untimedReload.status).toBe(200);
    const untimedReloadBody = studentAttemptPayloadSchema.parse(
      await untimedReload.json(),
    );
    expect(untimedReloadBody.expiresAt).toBeNull();
    expect(untimedReloadBody.serverNow).toBe(RELOAD_SERVER_NOW);

    payloadRpcResponse = Response.json(
      makePayloadRow({
        status: 'EXPIRED',
        server_now: EXPIRED_SERVER_NOW,
      }),
    );
    const expiredReload = await request(`/api/v1/attempts/${attemptId}`, {
      method: 'GET',
      token,
    });
    expect(expiredReload.status).toBe(200);
    const expiredBody = studentAttemptPayloadSchema.parse(
      await expiredReload.json(),
    );
    expect(expiredBody.serverNow).toBe(EXPIRED_SERVER_NOW);
    expect(expiredBody.expiresAt).toBe(EXPIRES_AT);
    expect(expiredBody.expiresAt).not.toBeNull();
    expect(
      Date.parse(expiredBody.serverNow) >=
        Date.parse(expiredBody.expiresAt ?? ''),
    ).toBe(true);
  });

  it('fails closed with 503 on malformed timing fields and hides timing on 401/403/404', async () => {
    mockSupabase();
    const unauth = await request(`/api/v1/attempts/${attemptId}`, {
      method: 'GET',
    });
    expect(unauth.status).toBe(401);
    const unauthBody = await unauth.json();
    expect(unauthBody).not.toHaveProperty('serverNow');
    expect(unauthBody).not.toHaveProperty('expiresAt');

    const token = await signToken(studentId);
    payloadRpcResponse = Response.json(
      makePayloadRow({ server_now: 'not-a-timestamp' }),
    );
    const badServerNow = await request(`/api/v1/attempts/${attemptId}`, {
      method: 'GET',
      token,
    });
    expect(badServerNow.status).toBe(503);
    expect(problemDetailsSchema.parse(await badServerNow.json()).code).toBe(
      'ATTEMPTS_UNAVAILABLE',
    );

    const missingExpiresRow = makePayloadRow();
    delete (missingExpiresRow as Record<string, unknown>).expires_at;
    payloadRpcResponse = Response.json(missingExpiresRow);
    const missingExpires = await request(`/api/v1/attempts/${attemptId}`, {
      method: 'GET',
      token,
    });
    expect(missingExpires.status).toBe(503);
    expect(problemDetailsSchema.parse(await missingExpires.json()).code).toBe(
      'ATTEMPTS_UNAVAILABLE',
    );

    startRpcResponse = Response.json([
      makeStartRow({ server_now: 'not-a-timestamp' }),
    ]);
    const badStartServerNow = await request('/api/v1/attempts', {
      method: 'POST',
      token,
      body: { examId, mode: 'EXAM' },
    });
    expect(badStartServerNow.status).toBe(503);
    expect(
      problemDetailsSchema.parse(await badStartServerNow.json()).code,
    ).toBe('ATTEMPTS_UNAVAILABLE');

    payloadRpcResponse = Response.json(
      { code: '42501', message: 'assigned role required' },
      { status: 400 },
    );
    const forbidden = await request(`/api/v1/attempts/${attemptId}`, {
      method: 'GET',
      token,
    });
    expect(forbidden.status).toBe(403);
    const forbiddenBody = await forbidden.json();
    expect(forbiddenBody).not.toHaveProperty('serverNow');
    expect(forbiddenBody).not.toHaveProperty('expiresAt');

    payloadRpcResponse = Response.json(
      { code: 'P0002', message: 'attempt not found' },
      { status: 400 },
    );
    const notFound = await request(`/api/v1/attempts/${attemptId}`, {
      method: 'GET',
      token,
    });
    expect(notFound.status).toBe(404);
    const notFoundBody = await notFound.json();
    expect(notFoundBody).not.toHaveProperty('serverNow');
    expect(notFoundBody).not.toHaveProperty('expiresAt');
  });

  it('documents startedAt, expiresAt, and serverNow as required properties in OpenAPI', async () => {
    const res = await app.request('/api/v1/openapi.json');
    expect(res.status).toBe(200);
    const doc = (await res.json()) as {
      paths: {
        '/api/v1/attempts': {
          post: {
            responses: Record<
              string,
              {
                content: {
                  'application/json': { schema: { required?: string[] } };
                };
              }
            >;
          };
        };
        '/api/v1/attempts/{attemptId}': {
          get: {
            responses: Record<
              string,
              {
                content: {
                  'application/json': { schema: { required?: string[] } };
                };
              }
            >;
          };
        };
      };
    };

    for (const status of ['200', '201']) {
      const required =
        doc.paths['/api/v1/attempts'].post.responses[status]?.content[
          'application/json'
        ].schema.required ?? [];
      expect(required).toEqual(
        expect.arrayContaining(['startedAt', 'expiresAt', 'serverNow']),
      );
    }

    const getRequired =
      doc.paths['/api/v1/attempts/{attemptId}'].get.responses['200']?.content[
        'application/json'
      ].schema.required ?? [];
    expect(getRequired).toEqual(
      expect.arrayContaining(['startedAt', 'expiresAt', 'serverNow']),
    );
  });
});
