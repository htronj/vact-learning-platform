import {
  problemDetailsSchema,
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
const attemptId = '00000000-0000-4000-8000-000000326001';
const examId = '00000000-0000-4000-8000-000000310001';
const versionId = '00000000-0000-4000-8000-000000310101';
const aq1Id = '00000000-0000-4000-8000-000000326101';
const opt1a = '00000000-0000-4000-8000-000000303001';
const opt1b = '00000000-0000-4000-8000-000000303002';

const forbiddenKeys = new Set([
  'correctOptionId',
  'correct_option_id',
  'explanation',
  'hint',
  'isCorrect',
  'is_correct',
  'awardedPoints',
  'awarded_points',
  'rawScore',
  'raw_score',
  'scoringRuleVersion',
  'scoring_rule_version',
]);

function collectForbiddenKeys(value: unknown, found: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const item of value) collectForbiddenKeys(item, found);
    return found;
  }
  if (value && typeof value === 'object') {
    for (const [key, nested] of Object.entries(value)) {
      if (forbiddenKeys.has(key)) found.push(key);
      collectForbiddenKeys(nested, found);
    }
  }
  return found;
}

describe('T032.6 zero-leakage student attempt payload API', () => {
  let key: Awaited<ReturnType<typeof generateKeyPair>>;
  let jwks: { keys: unknown[] };
  let project: string;
  let rpcResponse: Response;
  let lastCall: { auth: string | null; body: unknown } | null;

  beforeAll(async () => {
    key = await generateKeyPair('ES256');
    jwks = {
      keys: [
        {
          ...(await exportJWK(key.publicKey)),
          kid: 'test-key-attempt-payload',
          alg: 'ES256',
          use: 'sig',
        },
      ],
    };
  });

  function makePayload() {
    return {
      attempt_id: attemptId,
      exam_id: examId,
      exam_title: 'Đề thi thử mẫu',
      exam_version_id: versionId,
      mode: 'EXAM',
      status: 'IN_PROGRESS',
      started_at: '2026-12-30T00:00:00.000Z',
      expires_at: '2026-12-30T00:45:00.000Z',
      server_now: '2026-12-30T00:01:00.000Z',
      max_score: '10.00',
      revision: 1,
      question_count: 1,
      questions: [
        {
          attempt_question_id: aq1Id,
          sort_order: 1,
          points: '10.00',
          subject_code: 'math',
          subject_name: 'Toán',
          content: '2 + 2 = ?',
          difficulty: 'easy',
          estimated_seconds: 60,
          group_version_id: null,
          group_title: null,
          group_content: null,
          options: [
            { id: opt1b, content: '5' },
            { id: opt1a, content: '4' },
          ],
          selected_option_id: opt1a,
          is_marked: true,
          time_spent_seconds: 42,
          answered_at: '2026-12-30T00:00:42.000Z',
        },
      ],
    };
  }

  beforeEach(() => {
    project = `https://ap-${crypto.randomUUID()}.supabase.co`;
    lastCall = null;
    rpcResponse = Response.json(makePayload());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function signToken(userId: string) {
    return new SignJWT({ sub: userId, role: 'authenticated' })
      .setProtectedHeader({ alg: 'ES256', kid: 'test-key-attempt-payload' })
      .setIssuer(`${project}/auth/v1`)
      .setAudience('authenticated')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(key.privateKey);
  }

  function mockSupabase() {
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
      if (url.endsWith('/rest/v1/rpc/get_attempt_payload')) {
        lastCall = {
          auth: headers.get('Authorization'),
          body: JSON.parse(String(init?.body ?? '{}')),
        };
        return rpcResponse.clone();
      }
      return new Response('unexpected', { status: 500 });
    });
  }

  function getPayload(path: string, token?: string) {
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    return app.request(
      path,
      { method: 'GET', headers },
      {
        SUPABASE_URL: project,
        SUPABASE_PUBLISHABLE_KEY: 'publishable-test-key',
      },
    );
  }

  it('returns student-safe attempt DTO with zero secret/grading keys, Bearer forwarding, and no-store', async () => {
    mockSupabase();
    const token = await signToken(studentId);
    const res = await getPayload(`/api/v1/attempts/${attemptId}`, token);
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('X-Request-Id')).toBeTruthy();
    expect(lastCall).toEqual({
      auth: `Bearer ${token}`,
      body: { p_attempt_id: attemptId },
    });

    const raw = await res.json();
    expect(collectForbiddenKeys(raw)).toEqual([]);
    const parsed = studentAttemptPayloadSchema.parse(raw);
    expect(parsed.attemptId).toBe(attemptId);
    expect(parsed.questionCount).toBe(1);
    expect(parsed.questions[0]?.options.map((o) => o.id)).toEqual([
      opt1b,
      opt1a,
    ]);
    expect(parsed.questions[0]?.selectedOptionId).toBe(opt1a);
    expect(parsed.questions[0]?.isMarked).toBe(true);
    expect(parsed.questions[0]?.timeSpentSeconds).toBe(42);
  });

  it('rejects unauthenticated (401), invalid UUID (400), roleless (403), and cross-user/missing (404)', async () => {
    mockSupabase();
    expect((await getPayload(`/api/v1/attempts/${attemptId}`)).status).toBe(
      401,
    );

    const token = await signToken(studentId);
    const badId = await getPayload('/api/v1/attempts/not-a-uuid', token);
    expect(badId.status).toBe(400);
    expect(problemDetailsSchema.parse(await badId.json()).code).toBe(
      'INVALID_ATTEMPT_INPUT',
    );

    rpcResponse = Response.json(
      { code: 'P0002', message: 'attempt not found' },
      { status: 400 },
    );
    const missing = await getPayload(`/api/v1/attempts/${attemptId}`, token);
    expect(missing.status).toBe(404);
    expect(missing.headers.get('Cache-Control')).toBe('no-store');
    expect(problemDetailsSchema.parse(await missing.json()).code).toBe(
      'ATTEMPT_NOT_FOUND',
    );

    rpcResponse = Response.json(
      { code: '42501', message: 'assigned role required' },
      { status: 400 },
    );
    const forbidden = await getPayload(`/api/v1/attempts/${attemptId}`, token);
    expect(forbidden.status).toBe(403);
    expect(problemDetailsSchema.parse(await forbidden.json()).code).toBe(
      'ATTEMPT_FORBIDDEN',
    );
  });

  it.each([
    ['raw_score', (p: Record<string, unknown>) => (p.raw_score = '10.00')],
    [
      'correct_option_id',
      (p: { questions: Record<string, unknown>[] }) =>
        (p.questions[0]!.correct_option_id = opt1a),
    ],
    [
      'explanation',
      (p: { questions: Record<string, unknown>[] }) =>
        (p.questions[0]!.explanation = 'secret'),
    ],
    [
      'hint',
      (p: { questions: Record<string, unknown>[] }) =>
        (p.questions[0]!.hint = 'secret'),
    ],
    [
      'is_correct',
      (p: { questions: Record<string, unknown>[] }) =>
        (p.questions[0]!.is_correct = true),
    ],
    [
      'awarded_points',
      (p: { questions: Record<string, unknown>[] }) =>
        (p.questions[0]!.awarded_points = '10.00'),
    ],
    [
      'option.is_correct',
      (p: { questions: { options: Record<string, unknown>[] }[] }) =>
        (p.questions[0]!.options[0]!.is_correct = true),
    ],
  ])('fails closed with 503 if RPC leaks %s', async (_label, mutate) => {
    mockSupabase();
    const token = await signToken(studentId);
    const leaky = makePayload();
    mutate(leaky as never);
    rpcResponse = Response.json(leaky);

    const res = await getPayload(`/api/v1/attempts/${attemptId}`, token);
    expect(res.status).toBe(503);
    expect(res.headers.get('Content-Type')).toContain(
      'application/problem+json',
    );
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(problemDetailsSchema.parse(await res.json()).code).toBe(
      'ATTEMPTS_UNAVAILABLE',
    );
  });

  it('documents GET /api/v1/attempts/{attemptId} in OpenAPI', async () => {
    const res = await app.request('/api/v1/openapi.json');
    expect(res.status).toBe(200);
    const doc = (await res.json()) as {
      paths: Record<string, Record<string, unknown>>;
    };
    expect(doc.paths['/api/v1/attempts/{attemptId}']?.get).toBeTruthy();
  });
});
