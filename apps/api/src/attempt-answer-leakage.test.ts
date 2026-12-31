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
const attemptId = '00000000-0000-4000-8000-000000394001';
const examId = '00000000-0000-4000-8000-000000310001';
const versionId = '00000000-0000-4000-8000-000000310101';
const aq1Id = '00000000-0000-4000-8000-000000394101';
const opt1a = '00000000-0000-4000-8000-000000394201';

const forbiddenStrings = [
  'correctOptionId',
  'correct_option_id',
  'isCorrect',
  'is_correct',
  'awardedPoints',
  'awarded_points',
  'explanation',
  'hint',
];

function expectNoForbiddenText(raw: string, label: string) {
  for (const key of forbiddenStrings) {
    expect(raw, `${label} must not leak ${key}`).not.toContain(`"${key}"`);
  }
}

describe('T039.4 end-to-end HTTP answer-key and unreleased-score leakage audit', () => {
  let key: Awaited<ReturnType<typeof generateKeyPair>>;
  let jwks: { keys: unknown[] };
  let project: string;

  beforeAll(async () => {
    key = await generateKeyPair('ES256');
    jwks = {
      keys: [
        {
          ...(await exportJWK(key.publicKey)),
          kid: 'test-key-leak-audit',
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
      .setProtectedHeader({ alg: 'ES256', kid: 'test-key-leak-audit' })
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
      if (match) return handler(match[1]);
      return new Response('unexpected', { status: 500 });
    });
  }

  function callApi(
    path: string,
    token: string,
    init: { method?: string; body?: unknown } = {},
  ) {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
    };
    const body =
      init.body !== undefined ? JSON.stringify(init.body) : undefined;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    return app.request(
      path,
      { method: init.method ?? 'GET', headers, body },
      {
        SUPABASE_URL: project,
        SUPABASE_PUBLISHABLE_KEY: 'publishable-test-key',
      },
    );
  }

  function makeQuestion() {
    return {
      attempt_question_id: aq1Id,
      sort_order: 1,
      points: '10.00',
      subject_code: 'math',
      subject_name: 'Toán học',
      content: '1 + 1 = ?',
      difficulty: 'easy',
      estimated_seconds: 60,
      group_version_id: null,
      group_title: null,
      group_content: null,
      options: [{ id: opt1a, content: '2' }],
      selected_option_id: opt1a,
      is_marked: false,
      time_spent_seconds: 10,
      answered_at: '2026-12-31T08:05:00.000Z',
    };
  }

  it('sets Cache-Control: no-store and fails closed (503) when any of the 5 assessment endpoints receives a leaked key', async () => {
    const token = await signToken(studentId);
    const basePayload = {
      attempt_id: attemptId,
      exam_id: examId,
      exam_title: 'Đề thi thử',
      exam_version_id: versionId,
      mode: 'EXAM',
      status: 'IN_PROGRESS',
      started_at: '2026-12-31T08:00:00.000Z',
      expires_at: '2026-12-31T08:45:00.000Z',
      server_now: '2026-12-31T08:10:00.000Z',
      max_score: '10.00',
      revision: 0,
      question_count: 1,
      questions: [{ ...makeQuestion(), correct_option_id: opt1a }],
    };

    const cases: {
      label: string;
      path: string;
      method?: string;
      body?: unknown;
      leakyRpc: Response;
    }[] = [
      {
        label: 'GET /attempts',
        path: '/api/v1/attempts',
        leakyRpc: Response.json({
          items: [
            {
              attempt_id: attemptId,
              exam_id: examId,
              exam_title: 'Đề',
              exam_version_id: versionId,
              mode: 'EXAM',
              status: 'IN_PROGRESS',
              started_at: '2026-12-31T08:00:00.000Z',
              expires_at: null,
              submitted_at: null,
              finalized_at: null,
              question_count: 1,
              raw_score: null,
              max_score: '10.00',
              correct_count: null,
              wrong_count: null,
              blank_count: null,
              revision: 0,
              explanation: 'secret',
            },
          ],
          total: 1,
          limit: 20,
          offset: 0,
        }),
      },
      {
        label: 'GET /attempts/:id',
        path: `/api/v1/attempts/${attemptId}`,
        leakyRpc: Response.json(basePayload),
      },
      {
        label: 'PUT /attempts/:id/answers',
        path: `/api/v1/attempts/${attemptId}/answers`,
        method: 'PUT',
        body: {
          expectedRevision: 0,
          mutationId: 'm1',
          items: [
            {
              attemptQuestionId: aq1Id,
              selectedOptionId: opt1a,
              isMarked: false,
            },
          ],
        },
        leakyRpc: Response.json([
          {
            outcome: 'SAVED',
            attempt_id: attemptId,
            status: 'IN_PROGRESS',
            revision: 1,
            server_now: '2026-12-31T08:10:00.000Z',
            saved_count: 1,
            is_replay: false,
            is_correct: true,
          },
        ]),
      },
      {
        label: 'POST /attempts/:id/submit',
        path: `/api/v1/attempts/${attemptId}/submit`,
        method: 'POST',
        leakyRpc: Response.json([
          {
            attempt_id: attemptId,
            status: 'GRADED',
            raw_score: null,
            max_score: '10.00',
            correct_count: null,
            wrong_count: null,
            blank_count: null,
            submitted_at: '2026-12-31T08:10:00.000Z',
            finalized_at: '2026-12-31T08:10:00.000Z',
            server_now: '2026-12-31T08:10:00.000Z',
            revision: 1,
            is_replay: false,
            awarded_points: '10.00',
          },
        ]),
      },
      {
        label: 'GET /attempts/:id/review (unreleased)',
        path: `/api/v1/attempts/${attemptId}/review`,
        leakyRpc: Response.json({
          attempt_id: attemptId,
          exam_id: examId,
          exam_title: 'Đề',
          exam_version_id: versionId,
          mode: 'EXAM',
          status: 'GRADED',
          started_at: '2026-12-31T08:00:00.000Z',
          expires_at: null,
          submitted_at: '2026-12-31T08:10:00.000Z',
          finalized_at: '2026-12-31T08:10:00.000Z',
          server_now: '2026-12-31T08:15:00.000Z',
          max_score: '10.00',
          question_count: 1,
          score_released: false,
          feedback_released: false,
          score_release_at: '2027-01-01T00:00:00.000Z',
          feedback_release_at: null,
          revision: 1,
          raw_score: '10.00',
          correct_count: 1,
          wrong_count: 0,
          blank_count: 0,
          questions: [makeQuestion()],
        }),
      },
    ];

    for (const testCase of cases) {
      vi.restoreAllMocks();
      mockRpc(() => testCase.leakyRpc.clone());
      const res = await callApi(testCase.path, token, {
        method: testCase.method,
        body: testCase.body,
      });
      expect(res.status, testCase.label).toBe(503);
      expect(res.headers.get('Cache-Control'), testCase.label).toBe('no-store');
      const raw = await res.text();
      expectNoForbiddenText(raw, testCase.label);
      expect(problemDetailsSchema.parse(JSON.parse(raw)).code).toBe(
        'ATTEMPTS_UNAVAILABLE',
      );
    }
  });

  it('omits unreleased keys in clean review/payload responses and enforces 404 cross-user & 409 in-progress', async () => {
    const token = await signToken(studentId);
    mockRpc((name) => {
      if (name === 'get_attempt_review') {
        return Response.json({
          attempt_id: attemptId,
          exam_id: examId,
          exam_title: 'Đề',
          exam_version_id: versionId,
          mode: 'EXAM',
          status: 'GRADED',
          started_at: '2026-12-31T08:00:00.000Z',
          expires_at: null,
          submitted_at: '2026-12-31T08:10:00.000Z',
          finalized_at: '2026-12-31T08:10:00.000Z',
          server_now: '2026-12-31T08:15:00.000Z',
          max_score: '10.00',
          question_count: 1,
          score_released: false,
          feedback_released: false,
          score_release_at: '2027-01-01T00:00:00.000Z',
          feedback_release_at: null,
          revision: 1,
          questions: [makeQuestion()],
        });
      }
      return Response.json(
        { code: 'P0002', message: 'attempt not found' },
        { status: 400 },
      );
    });

    const reviewRes = await callApi(
      `/api/v1/attempts/${attemptId}/review`,
      token,
    );
    expect(reviewRes.status).toBe(200);
    expect(reviewRes.headers.get('Cache-Control')).toBe('no-store');
    const rawReview = await reviewRes.text();
    expectNoForbiddenText(rawReview, 'pre-score review');
    for (const key of [
      'rawScore',
      'raw_score',
      'correctCount',
      'correct_count',
      'wrongCount',
      'wrong_count',
      'blankCount',
      'blank_count',
    ]) {
      expect(rawReview, `pre-score review must omit ${key}`).not.toContain(
        `"${key}"`,
      );
    }
    attemptReviewResponseSchema.parse(JSON.parse(rawReview));

    const crossUserRes = await callApi(`/api/v1/attempts/${attemptId}`, token);
    expect(crossUserRes.status).toBe(404);
    expect(crossUserRes.headers.get('Cache-Control')).toBe('no-store');
    expectNoForbiddenText(await crossUserRes.text(), 'cross-user 404');

    vi.restoreAllMocks();
    mockRpc(() =>
      Response.json(
        { code: 'P0002', message: 'attempt not found' },
        { status: 400 },
      ),
    );
    const crossUserReviewRes = await callApi(
      `/api/v1/attempts/${attemptId}/review`,
      token,
    );
    expect(crossUserReviewRes.status).toBe(404);
    expect(crossUserReviewRes.headers.get('Cache-Control')).toBe('no-store');
    expectNoForbiddenText(
      await crossUserReviewRes.text(),
      'cross-user review 404',
    );

    vi.restoreAllMocks();
    mockRpc(() =>
      Response.json(
        { code: '55000', message: 'attempt not finalized' },
        { status: 400 },
      ),
    );
    const inProgressRes = await callApi(
      `/api/v1/attempts/${attemptId}/review`,
      token,
    );
    expect(inProgressRes.status).toBe(409);
    expect(inProgressRes.headers.get('Cache-Control')).toBe('no-store');
    expectNoForbiddenText(await inProgressRes.text(), 'in-progress 409');
  });
});
