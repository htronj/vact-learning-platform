import {
  problemDetailsSchema,
  studentDashboardResponseSchema,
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
const attemptId = '00000000-0000-4000-8000-000000431001';
const examId = '00000000-0000-4000-8000-000000431101';
const mathId = '00000000-0000-4000-8000-000000431201';
const topicId = '00000000-0000-4000-8000-000000431301';

describe('T043.1 GET /api/v1/analytics/dashboard', () => {
  let key: Awaited<ReturnType<typeof generateKeyPair>>;
  let jwks: { keys: unknown[] };
  let project: string;

  beforeAll(async () => {
    key = await generateKeyPair('ES256');
    jwks = {
      keys: [
        {
          ...(await exportJWK(key.publicKey)),
          kid: 'test-key-dashboard',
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
      .setProtectedHeader({ alg: 'ES256', kid: 'test-key-dashboard' })
      .setIssuer(`${project}/auth/v1`)
      .setAudience('authenticated')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(key.privateKey);
  }

  function mockRpc(handler: (rpcName: string) => Response) {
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
      const match = /\/rest\/v1\/rpc\/([a-z0-9_]+)$/.exec(url);
      if (match) {
        if (match[1] === 'has_current_role') {
          return Response.json(true);
        }
        return handler(match[1]);
      }
      return new Response('unexpected', { status: 500 });
    });
  }

  function callDashboard(token?: string) {
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    return app.request(
      '/api/v1/analytics/dashboard',
      { method: 'GET', headers },
      {
        SUPABASE_URL: project,
        SUPABASE_PUBLISHABLE_KEY: 'publishable-test-key',
      },
    );
  }

  it('returns 200 with mapped camelCase dashboard payload and Cache-Control: no-store', async () => {
    const token = await signToken(studentId);
    mockRpc((name) => {
      expect(name).toBe('get_student_dashboard');
      return Response.json({
        has_data: true,
        latest_score: {
          attempt_id: attemptId,
          exam_id: examId,
          exam_title: 'Đề thi thử 02',
          raw_score: '820.00',
          max_score: '1200.00',
          submitted_at: '2026-12-30T10:00:00.000Z',
          finalized_at: '2026-12-30T10:00:00.000Z',
        },
        highest_score: {
          attempt_id: attemptId,
          exam_id: examId,
          exam_title: 'Đề thi thử 02',
          raw_score: '820.00',
          max_score: '1200.00',
          submitted_at: '2026-12-30T10:00:00.000Z',
          finalized_at: '2026-12-30T10:00:00.000Z',
        },
        summary: {
          total_practiced_questions: 120,
          total_correct: 82,
          total_wrong: 30,
          total_blank: 8,
          overall_accuracy: '73.21',
          streak_days: 5,
          total_study_seconds: 5400,
        },
        settings: {
          target_score: '950',
          exam_date: '2027-05-09',
          daily_study_minutes: 45,
        },
        in_progress_attempt: null,
        subjects: [
          {
            subject_id: mathId,
            code: 'math',
            name: 'Toán học',
            total_answered: 30,
            total_correct: 24,
            total_wrong: 6,
            total_blank: 2,
            accuracy: '80.00',
          },
        ],
        strong_topics: [
          {
            topic_id: topicId,
            topic_name: 'Hàm số',
            subject_code: 'math',
            mastery_score: '82.50',
            attempts_count: 3,
          },
        ],
        weak_topics: [],
        recent_activity: [
          {
            attempt_id: attemptId,
            exam_id: examId,
            exam_title: 'Đề thi thử 02',
            mode: 'EXAM',
            status: 'GRADED',
            started_at: '2026-12-30T08:00:00.000Z',
            submitted_at: '2026-12-30T10:00:00.000Z',
            raw_score: '820.00',
            max_score: '1200.00',
          },
        ],
        server_now: '2026-12-31T08:00:00.000Z',
      });
    });

    const res = await callDashboard(token);
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const body = studentDashboardResponseSchema.parse(await res.json());
    expect(body.hasData).toBe(true);
    expect(body.latestScore?.rawScore).toBe(820);
    expect(body.summary.overallAccuracy).toBe(73.21);
    expect(body.settings.examDate).toBe('2027-05-09');
    expect(body.strongTopics[0].masteryScore).toBe(82.5);
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await callDashboard();
    expect(res.status).toBe(401);
  });

  it('returns 403 with Cache-Control: no-store when caller lacks an assigned role', async () => {
    const token = await signToken(studentId);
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
      if (url.endsWith('/rest/v1/rpc/has_current_role')) {
        return Response.json(false);
      }
      return new Response('unexpected', { status: 500 });
    });

    const res = await callDashboard(token);
    expect(res.status).toBe(403);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('returns 200 for an empty new student with hasData = false and null scores/settings', async () => {
    const token = await signToken(studentId);
    mockRpc(() =>
      Response.json({
        has_data: false,
        latest_score: null,
        highest_score: null,
        summary: {
          total_practiced_questions: 0,
          total_correct: 0,
          total_wrong: 0,
          total_blank: 0,
          overall_accuracy: null,
          streak_days: 0,
          total_study_seconds: 0,
        },
        settings: {
          target_score: null,
          exam_date: null,
          daily_study_minutes: null,
        },
        in_progress_attempt: null,
        subjects: [],
        strong_topics: [],
        weak_topics: [],
        recent_activity: [],
        server_now: '2026-12-31T08:00:00.000Z',
      }),
    );

    const res = await callDashboard(token);
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const body = studentDashboardResponseSchema.parse(await res.json());
    expect(body.hasData).toBe(false);
    expect(body.summary.overallAccuracy).toBeNull();
  });

  it('fails closed with 503 ANALYTICS_UNAVAILABLE on malformed or leaky RPC payload', async () => {
    const token = await signToken(studentId);
    mockRpc(() =>
      Response.json({
        has_data: false,
        latest_score: null,
        highest_score: null,
        summary: {
          total_practiced_questions: 0,
          total_correct: 0,
          total_wrong: 0,
          total_blank: 0,
          overall_accuracy: null,
          streak_days: 0,
          total_study_seconds: 0,
        },
        settings: {
          target_score: null,
          exam_date: null,
          daily_study_minutes: null,
        },
        in_progress_attempt: null,
        subjects: [],
        strong_topics: [],
        weak_topics: [],
        recent_activity: [],
        server_now: '2026-12-31T08:00:00.000Z',
        correct_option_id: '00000000-0000-4000-8000-000000000099',
      }),
    );

    const res = await callDashboard(token);
    expect(res.status).toBe(503);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const raw = await res.text();
    expect(raw).not.toContain('correct_option_id');
    expect(problemDetailsSchema.parse(JSON.parse(raw)).code).toBe(
      'ANALYTICS_UNAVAILABLE',
    );
  });

  it('documents /api/v1/analytics/dashboard in OpenAPI', async () => {
    const res = await app.request('/api/v1/openapi.json');
    expect(res.status).toBe(200);
    const doc = (await res.json()) as { paths: Record<string, unknown> };
    expect(doc.paths['/api/v1/analytics/dashboard']).toBeDefined();
  });
});
