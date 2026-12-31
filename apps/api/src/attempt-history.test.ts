import {
  listAttemptsResponseSchema,
  problemDetailsSchema,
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
const examId = '00000000-0000-4000-8000-000000310001';
const versionId = '00000000-0000-4000-8000-000000310101';
const gradedId = '00000000-0000-4000-8000-000000391001';
const inProgressId = '00000000-0000-4000-8000-000000391002';

describe('T039.1 GET /api/v1/attempts', () => {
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
          kid: 'test-key-attempt-history',
          alg: 'ES256',
          use: 'sig',
        },
      ],
    };
  });

  function makePayload(overrides: Record<string, unknown> = {}) {
    return {
      items: [
        {
          attempt_id: inProgressId,
          exam_id: examId,
          exam_title: 'Đề mẫu V-ACT',
          exam_version_id: versionId,
          mode: 'EXAM',
          status: 'IN_PROGRESS',
          started_at: '2026-12-03T08:00:00.000Z',
          expires_at: '2026-12-03T08:45:00.000Z',
          submitted_at: null,
          finalized_at: null,
          question_count: 36,
          raw_score: null,
          max_score: '360.00',
          correct_count: null,
          wrong_count: null,
          blank_count: null,
          revision: 0,
        },
        {
          attempt_id: gradedId,
          exam_id: examId,
          exam_title: 'Đề mẫu V-ACT',
          exam_version_id: versionId,
          mode: 'EXAM',
          status: 'GRADED',
          started_at: '2026-12-01T08:00:00.000Z',
          expires_at: '2026-12-01T08:45:00.000Z',
          submitted_at: '2026-12-01T08:30:00.000Z',
          finalized_at: '2026-12-01T08:30:00.000Z',
          question_count: 36,
          raw_score: '100.00',
          max_score: '360.00',
          correct_count: 10,
          wrong_count: 6,
          blank_count: 20,
          revision: 2,
        },
      ],
      total: 2,
      limit: 20,
      offset: 0,
      ...overrides,
    };
  }

  beforeEach(() => {
    project = `https://sb-${crypto.randomUUID()}.supabase.co`;
    lastRpcCall = null;
    rpcResponse = Response.json(makePayload());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function signToken(userId: string) {
    return new SignJWT({ sub: userId, role: 'authenticated' })
      .setProtectedHeader({ alg: 'ES256', kid: 'test-key-attempt-history' })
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
      if (url.endsWith('/rest/v1/rpc/list_my_attempts')) {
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

  function getHistory(
    path: string,
    token?: string,
    env: Record<string, string> = {
      SUPABASE_URL: project,
      SUPABASE_PUBLISHABLE_KEY: 'publishable-test-key',
    },
  ) {
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    return app.request(path, { method: 'GET', headers }, env);
  }

  it('returns paginated owner-scoped history with null IN_PROGRESS scores and no-store caching', async () => {
    mockSupabase();
    const token = await signToken(studentId);
    const res = await getHistory(
      '/api/v1/attempts?limit=10&offset=5&status=GRADED&mode=EXAM',
      token,
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('X-Request-Id')).toBeTruthy();

    expect(lastRpcCall?.auth).toBe(`Bearer ${token}`);
    expect(lastRpcCall?.body).toEqual({
      p_limit: 10,
      p_offset: 5,
      p_status: 'GRADED',
      p_mode: 'EXAM',
    });

    const parsed = listAttemptsResponseSchema.parse(await res.json());
    expect(parsed.total).toBe(2);
    expect(parsed.items[0]?.status).toBe('IN_PROGRESS');
    expect(parsed.items[0]?.rawScore).toBeNull();
    expect(parsed.items[0]?.correctCount).toBeNull();
    expect(parsed.items[0]?.maxScore).toBe(360);
    expect(parsed.items[1]?.status).toBe('GRADED');
    expect(parsed.items[1]?.rawScore).toBe(100);
    expect(parsed.items[1]?.wrongCount).toBe(6);
    expect(parsed.items[1]?.blankCount).toBe(20);
  });

  it('rejects 401, 403, invalid query params (400), and fails closed (503) on malformed or leaky rows', async () => {
    mockSupabase();

    expect((await getHistory('/api/v1/attempts')).status).toBe(401);

    const token = await signToken(studentId);
    for (const badPath of [
      '/api/v1/attempts?limit=0',
      '/api/v1/attempts?limit=51',
      '/api/v1/attempts?offset=-1',
      '/api/v1/attempts?offset=2147483648',
      '/api/v1/attempts?limit=abc',
      '/api/v1/attempts?status=BAD',
      '/api/v1/attempts?mode=BAD',
    ]) {
      const res = await getHistory(badPath, token);
      expect(res.status).toBe(400);
      expect(problemDetailsSchema.parse(await res.json()).code).toBe(
        'INVALID_ATTEMPT_INPUT',
      );
    }

    rpcResponse = Response.json(
      { code: '42501', message: 'assigned role required' },
      { status: 400 },
    );
    expect((await getHistory('/api/v1/attempts', token)).status).toBe(403);

    const payload = makePayload();
    (payload.items[0] as Record<string, unknown>).correct_option_id = studentId;
    rpcResponse = Response.json(payload);
    const leaky = await getHistory('/api/v1/attempts', token);
    expect(leaky.status).toBe(503);
    expect(problemDetailsSchema.parse(await leaky.json()).code).toBe(
      'ATTEMPTS_UNAVAILABLE',
    );

    const missingKey = await getHistory('/api/v1/attempts', token, {
      SUPABASE_URL: project,
    });
    expect(missingKey.status).toBe(503);
  });

  it('documents GET /api/v1/attempts in OpenAPI', async () => {
    const res = await app.request('/api/v1/openapi.json');
    expect(res.status).toBe(200);
    const doc = (await res.json()) as {
      paths: Record<
        string,
        {
          get?: {
            security?: unknown[];
            responses?: Record<string, unknown>;
          };
        }
      >;
    };
    const getOp = doc.paths['/api/v1/attempts']?.get;
    expect(getOp?.security).toEqual([{ bearerAuth: [] }]);
    for (const code of ['200', '400', '401', '403', '503']) {
      expect(getOp?.responses?.[code]).toBeTruthy();
    }
  });
});
