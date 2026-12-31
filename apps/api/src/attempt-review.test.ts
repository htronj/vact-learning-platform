import {
  attemptReviewResponseSchema,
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
const attemptId = '00000000-0000-4000-8000-000000392001';
const examId = '00000000-0000-4000-8000-000000310001';
const versionId = '00000000-0000-4000-8000-000000310101';
const aq1Id = '00000000-0000-4000-8000-000000392101';
const opt1a = '00000000-0000-4000-8000-000000392201';
const opt1b = '00000000-0000-4000-8000-000000392202';

describe('T039.2 GET /api/v1/attempts/{attemptId}/review', () => {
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
          kid: 'test-key-attempt-review',
          alg: 'ES256',
          use: 'sig',
        },
      ],
    };
  });

  function makeBaseQuestion() {
    return {
      attempt_question_id: aq1Id,
      sort_order: 1,
      points: '10.00',
      subject_code: 'math',
      subject_name: 'Toán học',
      content: 'Tính $1 + 1$',
      difficulty: 'easy',
      estimated_seconds: 60,
      group_version_id: null,
      group_title: null,
      group_content: null,
      options: [
        { id: opt1a, content: '2' },
        { id: opt1b, content: '3' },
      ],
      selected_option_id: opt1a,
      is_marked: false,
      time_spent_seconds: 12,
      answered_at: '2026-12-31T08:05:00.000Z',
    };
  }

  function makeBaseReview(overrides: Record<string, unknown> = {}) {
    return {
      attempt_id: attemptId,
      exam_id: examId,
      exam_title: 'Đề mẫu V-ACT',
      exam_version_id: versionId,
      mode: 'EXAM',
      status: 'GRADED',
      started_at: '2026-12-31T08:00:00.000Z',
      expires_at: '2026-12-31T08:45:00.000Z',
      submitted_at: '2026-12-31T08:30:00.000Z',
      finalized_at: '2026-12-31T08:30:00.000Z',
      server_now: '2026-12-31T09:00:00.000Z',
      max_score: '10.00',
      question_count: 1,
      score_released: true,
      feedback_released: true,
      score_release_at: null,
      feedback_release_at: null,
      revision: 2,
      raw_score: '10.00',
      correct_count: 1,
      wrong_count: 0,
      blank_count: 0,
      questions: [
        {
          ...makeBaseQuestion(),
          correct_option_id: opt1a,
          is_correct: true,
          awarded_points: '10.00',
          explanation: 'Vì 1 + 1 = 2.',
          hint: null,
        },
      ],
      ...overrides,
    };
  }

  beforeEach(() => {
    project = `https://sb-${crypto.randomUUID()}.supabase.co`;
    rpcResponse = Response.json(makeBaseReview());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function signToken(userId: string) {
    return new SignJWT({ sub: userId, role: 'authenticated' })
      .setProtectedHeader({ alg: 'ES256', kid: 'test-key-attempt-review' })
      .setIssuer(`${project}/auth/v1`)
      .setAudience('authenticated')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(key.privateKey);
  }

  function mockSupabase() {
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
      if (url.endsWith('/rest/v1/rpc/get_attempt_review')) {
        return rpcResponse.clone();
      }
      return new Response('unexpected', { status: 500 });
    });
  }

  function getReview(path: string, token?: string) {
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

  it('returns full released review with no-store caching', async () => {
    mockSupabase();
    const token = await signToken(studentId);
    const res = await getReview(`/api/v1/attempts/${attemptId}/review`, token);

    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const parsed = attemptReviewResponseSchema.parse(await res.json());
    expect(parsed.scoreReleased).toBe(true);
    expect(parsed.feedbackReleased).toBe(true);
    expect(parsed.rawScore).toBe(10);
    expect(parsed.questions[0]?.correctOptionId).toBe(opt1a);
    expect(parsed.questions[0]?.explanation).toBe('Vì 1 + 1 = 2.');

    // Offline-expired attempt finalized via get_attempt_payload leaves submitted_at = null.
    rpcResponse = Response.json(
      makeBaseReview({ status: 'EXPIRED', submitted_at: null }),
    );
    const offlineExpired = await getReview(
      `/api/v1/attempts/${attemptId}/review`,
      token,
    );
    expect(offlineExpired.status).toBe(200);
    const parsedExpired = attemptReviewResponseSchema.parse(
      await offlineExpired.json(),
    );
    expect(parsedExpired.status).toBe('EXPIRED');
    expect(parsedExpired.submittedAt).toBeNull();
  });

  it('physically omits feedback fields on score-only release and score fields on pre-score release', async () => {
    mockSupabase();
    const token = await signToken(studentId);

    // Score-only release
    rpcResponse = Response.json(
      makeBaseReview({
        feedback_released: false,
        feedback_release_at: '2026-12-31T12:00:00.000Z',
        questions: [makeBaseQuestion()],
      }),
    );
    const scoreOnlyRes = await getReview(
      `/api/v1/attempts/${attemptId}/review`,
      token,
    );
    expect(scoreOnlyRes.status).toBe(200);
    expect(scoreOnlyRes.headers.get('Cache-Control')).toBe('no-store');
    const scoreOnlyJson = (await scoreOnlyRes.json()) as Record<
      string,
      unknown
    >;
    const scoreOnly = attemptReviewResponseSchema.parse(scoreOnlyJson);
    expect(scoreOnly.rawScore).toBe(10);
    expect(scoreOnly.feedbackReleased).toBe(false);
    const q0 = scoreOnly.questions[0] as Record<string, unknown>;
    for (const secretKey of [
      'correctOptionId',
      'isCorrect',
      'awardedPoints',
      'explanation',
      'hint',
    ]) {
      expect(Object.prototype.hasOwnProperty.call(q0, secretKey)).toBe(false);
    }

    // Pre-score release
    const preScorePayload = makeBaseReview({
      score_released: false,
      feedback_released: false,
      score_release_at: '2026-12-31T11:00:00.000Z',
      feedback_release_at: '2026-12-31T12:00:00.000Z',
      questions: [makeBaseQuestion()],
    }) as Record<string, unknown>;
    delete preScorePayload.raw_score;
    delete preScorePayload.correct_count;
    delete preScorePayload.wrong_count;
    delete preScorePayload.blank_count;
    rpcResponse = Response.json(preScorePayload);

    const preScoreRes = await getReview(
      `/api/v1/attempts/${attemptId}/review`,
      token,
    );
    expect(preScoreRes.status).toBe(200);
    const preScoreJson = (await preScoreRes.json()) as Record<string, unknown>;
    attemptReviewResponseSchema.parse(preScoreJson);
    for (const scoreKey of [
      'rawScore',
      'correctCount',
      'wrongCount',
      'blankCount',
    ]) {
      expect(Object.prototype.hasOwnProperty.call(preScoreJson, scoreKey)).toBe(
        false,
      );
    }
  });

  it('rejects 401, 403, 404, 400, 409 ATTEMPT_NOT_FINALIZED, and fails closed 503 on leaked unreleased fields', async () => {
    mockSupabase();
    expect(
      (await getReview(`/api/v1/attempts/${attemptId}/review`)).status,
    ).toBe(401);

    const token = await signToken(studentId);
    expect(
      (await getReview('/api/v1/attempts/not-a-uuid/review', token)).status,
    ).toBe(400);

    rpcResponse = Response.json(
      { code: '42501', message: 'assigned role required' },
      { status: 400 },
    );
    expect(
      (await getReview(`/api/v1/attempts/${attemptId}/review`, token)).status,
    ).toBe(403);

    rpcResponse = Response.json(
      { code: 'P0002', message: 'attempt not found' },
      { status: 400 },
    );
    expect(
      (await getReview(`/api/v1/attempts/${attemptId}/review`, token)).status,
    ).toBe(404);

    rpcResponse = Response.json(
      { code: '55000', message: 'attempt not finalized' },
      { status: 400 },
    );
    const notFinal = await getReview(
      `/api/v1/attempts/${attemptId}/review`,
      token,
    );
    expect(notFinal.status).toBe(409);
    expect(problemDetailsSchema.parse(await notFinal.json()).code).toBe(
      'ATTEMPT_NOT_FINALIZED',
    );

    // Fail closed if upstream RPC leaks correct_option_id when feedback_released=false.
    rpcResponse = Response.json(
      makeBaseReview({
        feedback_released: false,
      }),
    );
    const leakedFeedback = await getReview(
      `/api/v1/attempts/${attemptId}/review`,
      token,
    );
    expect(leakedFeedback.status).toBe(503);
    expect(problemDetailsSchema.parse(await leakedFeedback.json()).code).toBe(
      'ATTEMPTS_UNAVAILABLE',
    );

    // Fail closed if upstream RPC leaks raw_score when score_released=false.
    rpcResponse = Response.json(
      makeBaseReview({
        score_released: false,
        feedback_released: false,
        questions: [makeBaseQuestion()],
      }),
    );
    const leakedScore = await getReview(
      `/api/v1/attempts/${attemptId}/review`,
      token,
    );
    expect(leakedScore.status).toBe(503);
  });

  it('documents GET /api/v1/attempts/{attemptId}/review in OpenAPI', async () => {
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
    const getOp = doc.paths['/api/v1/attempts/{attemptId}/review']?.get;
    expect(getOp?.security).toEqual([{ bearerAuth: [] }]);
    for (const code of ['200', '400', '401', '403', '404', '409', '503']) {
      expect(getOp?.responses?.[code]).toBeTruthy();
    }
  });
});
