import {
  problemDetailsSchema,
  studentAnalyticsChartsResponseSchema,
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
const attemptId = '00000000-0000-4000-8000-000000442001';
const examId = '00000000-0000-4000-8000-000000442101';

describe('T044 GET /api/v1/analytics/charts', () => {
  let key: Awaited<ReturnType<typeof generateKeyPair>>;
  let jwks: { keys: unknown[] };
  let project: string;

  beforeAll(async () => {
    key = await generateKeyPair('ES256');
    jwks = {
      keys: [
        {
          ...(await exportJWK(key.publicKey)),
          kid: 'test-key-charts',
          alg: 'ES256',
          use: 'sig',
        },
      ],
    };
  });

  beforeEach(() => {
    project = `https://sb-${crypto.randomUUID()}.supabase.co`;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function signToken(userId: string) {
    return new SignJWT({ sub: userId, role: 'authenticated' })
      .setProtectedHeader({ alg: 'ES256', kid: 'test-key-charts' })
      .setIssuer(`${project}/auth/v1`)
      .setAudience('authenticated')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(key.privateKey);
  }

  function mockRpc(handler: (rpcName: string, bodyText: string) => Response) {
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
      const match = /\/rest\/v1\/rpc\/([a-z0-9_]+)$/.exec(url);
      if (match) {
        if (match[1] === 'has_current_role') {
          return Response.json(true);
        }
        const bodyText = typeof init?.body === 'string' ? init.body : '';
        return handler(match[1], bodyText);
      }
      return new Response(null, { status: 404 });
    });
  }

  function callCharts(query = '', token?: string) {
    return app.request(
      `/api/v1/analytics/charts${query}`,
      {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      },
      {
        SUPABASE_URL: project,
        SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
      },
    );
  }

  it('returns 200 with mapped camelCase series for requested period and no-store header', async () => {
    const token = await signToken(studentId);
    let capturedBody = '';
    mockRpc((_name, bodyText) => {
      capturedBody = bodyText;
      return Response.json({
        period: 'week',
        bucket_unit: 'week',
        range_start: '2026-11-09',
        range_end: '2026-12-31',
        score_series: [
          {
            attempt_id: attemptId,
            exam_id: examId,
            exam_title: 'Đề thi thử 01',
            mode: 'EXAM',
            raw_score: '820.00',
            max_score: '1200.00',
            recorded_at: '2026-12-28T08:00:00.000Z',
          },
        ],
        question_series: [
          {
            bucket_start: '2026-12-28',
            answered_count: 20,
            correct_count: 15,
            wrong_count: 5,
            blank_count: 2,
          },
        ],
        server_now: '2026-12-31T08:00:00.000Z',
      });
    });

    const res = await callCharts('?period=week', token);
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(JSON.parse(capturedBody)).toEqual({ p_period: 'week' });
    const body = studentAnalyticsChartsResponseSchema.parse(await res.json());
    expect(body.period).toBe('week');
    expect(body.scoreSeries[0].rawScore).toBe(820);
    expect(body.questionSeries[0].answeredCount).toBe(20);
  });

  it('rejects unauthenticated requests with 401 and invalid period with 400', async () => {
    const unauth = await callCharts();
    expect(unauth.status).toBe(401);

    const token = await signToken(studentId);
    mockRpc(() => Response.json({}));
    const bad = await callCharts('?period=decade', token);
    expect(bad.status).toBe(400);
    expect(bad.headers.get('Content-Type')).toContain(
      'application/problem+json',
    );
    expect(bad.headers.get('Cache-Control')).toBe('no-store');
    expect(problemDetailsSchema.parse(await bad.json()).code).toBe(
      'INVALID_ANALYTICS_QUERY',
    );
  });

  it('returns 403 when RPC denies access', async () => {
    const token = await signToken(studentId);
    mockRpc(() =>
      Response.json(
        { code: '42501', message: 'assigned role required' },
        { status: 403 },
      ),
    );
    const res = await callCharts('?period=month', token);
    expect(res.status).toBe(403);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('fails closed with 503 on malformed or leaky RPC payload', async () => {
    const token = await signToken(studentId);
    mockRpc(() =>
      Response.json({
        period: 'month',
        bucket_unit: 'day',
        range_start: '2026-12-02',
        range_end: '2026-12-31',
        score_series: [],
        question_series: [],
        server_now: '2026-12-31T08:00:00.000Z',
        is_correct: true,
      }),
    );

    const res = await callCharts('?period=month', token);
    expect(res.status).toBe(503);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const raw = await res.text();
    expect(raw).not.toContain('is_correct');
    expect(problemDetailsSchema.parse(JSON.parse(raw)).code).toBe(
      'ANALYTICS_UNAVAILABLE',
    );
  });

  it('documents /api/v1/analytics/charts in OpenAPI', async () => {
    const res = await app.request('/api/v1/openapi.json');
    expect(res.status).toBe(200);
    const doc = (await res.json()) as { paths: Record<string, unknown> };
    expect(doc.paths['/api/v1/analytics/charts']).toBeDefined();
  });
});
