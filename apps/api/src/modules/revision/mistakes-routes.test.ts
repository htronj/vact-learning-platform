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
import app from '../../index';
import {
  getMyMistakeDetail,
  selectSimilarQuestions,
} from '../../infrastructure/mistakes';

const studentId = '00000000-0000-4000-8000-000000531001';
const q1 = '00000000-0000-4000-8000-000000531201';
const q2 = '00000000-0000-4000-8000-000000531202';
const q3 = '00000000-0000-4000-8000-000000531203';
const q4 = '00000000-0000-4000-8000-000000531204';
const q5 = '00000000-0000-4000-8000-000000531205';
const topicA = '00000000-0000-4000-8000-000000531101';
const nowIso = '2026-12-31T10:00:00.000Z';

const baseRpcDetail = {
  question_id: q1,
  question_version_id: '00000000-0000-4000-8000-000000531301',
  version_no: 1,
  attempt_id: '00000000-0000-4000-8000-000000531901',
  attempt_question_id: '00000000-0000-4000-8000-000000531902',
  subject_id: '00000000-0000-4000-8000-000000531801',
  subject_code: 'math',
  subject_name: 'Toán học',
  topic_id: topicA,
  topic_name: 'Hàm số',
  difficulty: 'medium' as const,
  content: 'Q1 V1 content',
  group_title: null,
  group_content: null,
  options: [
    {
      id: '00000000-0000-4000-8000-000000531401',
      content: 'A',
      sort_order: 1,
    },
  ],
  selected_option_id: '00000000-0000-4000-8000-000000531401',
  wrong_count: 2,
  last_wrong_at: nowIso,
  resolved_at: null,
  mistake_reason: null,
  next_review_at: null,
  interval_days: null,
  repetition_count: null,
  feedback_released: false,
  feedback_release_at: '2027-01-01T10:00:00.000Z',
  topic_mastery_score: 65,
  similar_candidates: [],
  server_now: nowIso,
};

describe('selectSimilarQuestions (T053.4)', () => {
  it('excludes self, unpublished, and unauthorized candidates, favoring same difficulty then adjacent', () => {
    const result = selectSimilarQuestions({
      originalQuestionId: q1,
      topicId: topicA,
      difficulty: 'medium',
      topicMasteryScore: 65,
      maxCount: 2,
      candidates: [
        {
          questionId: q1,
          questionVersionId: '00000000-0000-4000-8000-000000531301',
          contentExcerpt: 'Self question',
          difficulty: 'medium',
          subjectCode: 'math',
          topicId: topicA,
          topicName: 'Hàm số',
          hasAttempted: true,
          everWrong: true,
          recentRepeatCount: 0,
        },
        {
          questionId: q2,
          questionVersionId: '00000000-0000-4000-8000-000000531302',
          contentExcerpt: 'Draft',
          difficulty: 'medium',
          subjectCode: 'math',
          topicId: topicA,
          topicName: 'Hàm số',
          hasAttempted: false,
          everWrong: false,
          recentRepeatCount: 0,
          status: 'draft',
        },
        {
          questionId: q5,
          questionVersionId: '00000000-0000-4000-8000-000000531305',
          contentExcerpt: 'Unauthorized',
          difficulty: 'medium',
          subjectCode: 'math',
          topicId: topicA,
          topicName: 'Hàm số',
          hasAttempted: false,
          everWrong: false,
          recentRepeatCount: 0,
          authorized: false,
        },
        {
          questionId: q3,
          questionVersionId: '00000000-0000-4000-8000-000000531303',
          contentExcerpt: 'Same difficulty published',
          difficulty: 'medium',
          subjectCode: 'math',
          topicId: topicA,
          topicName: 'Hàm số',
          hasAttempted: false,
          everWrong: false,
          recentRepeatCount: 0,
        },
        {
          questionId: q4,
          questionVersionId: '00000000-0000-4000-8000-000000531304',
          contentExcerpt: 'Adjacent difficulty published',
          difficulty: 'easy',
          subjectCode: 'math',
          topicId: topicA,
          topicName: 'Hàm số',
          hasAttempted: false,
          everWrong: false,
          recentRepeatCount: 0,
        },
      ],
    });

    expect(result.similarQuestions.map((q) => q.questionId)).toEqual([q3, q4]);
    expect(result.similarNotice).toContain('độ khó lân cận');
  });

  it('prefers adjacent medium before distant hard when original is easy with high mastery', () => {
    const result = selectSimilarQuestions({
      originalQuestionId: q1,
      topicId: topicA,
      difficulty: 'easy',
      topicMasteryScore: 90,
      maxCount: 1,
      candidates: [
        {
          questionId: q2,
          questionVersionId: '00000000-0000-4000-8000-000000531302',
          contentExcerpt: 'Hard',
          difficulty: 'hard',
          subjectCode: 'math',
          topicId: topicA,
          topicName: 'Hàm số',
          hasAttempted: false,
          everWrong: false,
          recentRepeatCount: 0,
        },
        {
          questionId: q3,
          questionVersionId: '00000000-0000-4000-8000-000000531303',
          contentExcerpt: 'Medium adjacent',
          difficulty: 'medium',
          subjectCode: 'math',
          topicId: topicA,
          topicName: 'Hàm số',
          hasAttempted: false,
          everWrong: false,
          recentRepeatCount: 0,
        },
      ],
    });

    expect(result.similarQuestions.map((q) => q.questionId)).toEqual([q3]);
  });

  it('still selects same-difficulty hard candidates when masteryScore is low (20)', () => {
    const result = selectSimilarQuestions({
      originalQuestionId: q1,
      topicId: topicA,
      difficulty: 'hard',
      topicMasteryScore: 20,
      maxCount: 2,
      candidates: [
        {
          questionId: q2,
          questionVersionId: '00000000-0000-4000-8000-000000531302',
          contentExcerpt: 'Hard candidate',
          difficulty: 'hard',
          subjectCode: 'math',
          topicId: topicA,
          topicName: 'Hàm số',
          hasAttempted: false,
          everWrong: false,
          recentRepeatCount: 0,
        },
        {
          questionId: q3,
          questionVersionId: '00000000-0000-4000-8000-000000531303',
          contentExcerpt: 'Easy candidate',
          difficulty: 'easy',
          subjectCode: 'math',
          topicId: topicA,
          topicName: 'Hàm số',
          hasAttempted: false,
          everWrong: false,
          recentRepeatCount: 0,
        },
      ],
    });

    expect(result.similarQuestions.map((q) => q.questionId)).toEqual([q2, q3]);
  });

  it('handles null difficulty gracefully without dropping valid candidates', () => {
    const result = selectSimilarQuestions({
      originalQuestionId: q1,
      topicId: topicA,
      difficulty: null,
      topicMasteryScore: null,
      maxCount: 2,
      candidates: [
        {
          questionId: q2,
          questionVersionId: '00000000-0000-4000-8000-000000531302',
          contentExcerpt: 'Null diff candidate',
          difficulty: null,
          subjectCode: 'math',
          topicId: topicA,
          topicName: 'Hàm số',
          hasAttempted: false,
          everWrong: false,
          recentRepeatCount: 0,
        },
      ],
    });

    expect(result.similarQuestions).toHaveLength(1);
    expect(result.similarQuestions[0].difficulty).toBeNull();
  });

  it('includes null-difficulty candidates as fallback when original is medium', () => {
    const result = selectSimilarQuestions({
      originalQuestionId: q1,
      topicId: topicA,
      difficulty: 'medium',
      topicMasteryScore: 60,
      maxCount: 2,
      candidates: [
        {
          questionId: q2,
          questionVersionId: '00000000-0000-4000-8000-000000531302',
          contentExcerpt: 'Null diff candidate',
          difficulty: null,
          subjectCode: 'math',
          topicId: topicA,
          topicName: 'Hàm số',
          hasAttempted: false,
          everWrong: false,
          recentRepeatCount: 0,
        },
        {
          questionId: q3,
          questionVersionId: '00000000-0000-4000-8000-000000531303',
          contentExcerpt: 'Easy adjacent',
          difficulty: 'easy',
          subjectCode: 'math',
          topicId: topicA,
          topicName: 'Hàm số',
          hasAttempted: false,
          everWrong: false,
          recentRepeatCount: 0,
        },
      ],
    });

    expect(result.similarQuestions.map((q) => q.questionId)).toEqual([q3, q2]);
    expect(result.similarQuestions[1].difficulty).toBeNull();
  });
});

describe('mistakes routes end-to-end with real JWKS middleware (T053.1, T053.4)', () => {
  let key: Awaited<ReturnType<typeof generateKeyPair>>;
  let jwks: { keys: unknown[] };
  let project: string;

  beforeAll(async () => {
    key = await generateKeyPair('ES256');
    jwks = {
      keys: [
        {
          ...(await exportJWK(key.publicKey)),
          kid: 'test-key-mistakes',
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

  async function signToken(userId = studentId) {
    return new SignJWT({ sub: userId, role: 'authenticated' })
      .setProtectedHeader({ alg: 'ES256', kid: 'test-key-mistakes' })
      .setIssuer(`${project}/auth/v1`)
      .setAudience('authenticated')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(key.privateKey);
  }

  function mockRpcs(
    allowedRole: boolean,
    handlers: Record<string, (bodyText: string) => Response>,
  ) {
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
          return Response.json(allowedRole);
        }
        const handler = handlers[match[1]];
        if (handler) {
          const bodyText = typeof init?.body === 'string' ? init.body : '';
          return handler(bodyText);
        }
      }
      return new Response(null, { status: 404 });
    });
  }

  function env() {
    return {
      SUPABASE_URL: project,
      SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
    };
  }

  it('rejects unauthenticated GET /api/v1/mistakes with 401 and blocks unauthorized role with 403', async () => {
    mockRpcs(false, {});
    const r401 = await app.request('/api/v1/mistakes', {}, env());
    expect(r401.status).toBe(401);

    const token = await signToken();
    const r403 = await app.request(
      '/api/v1/mistakes',
      { headers: { Authorization: `Bearer ${token}` } },
      env(),
    );
    expect(r403.status).toBe(403);
    expect(r403.headers.get('Content-Type')).toContain(
      'application/problem+json',
    );
  });

  it('validates query params (limit>50, invalid status, unknown field) and forwards filters cleanly', async () => {
    let capturedBody = '';
    mockRpcs(true, {
      list_my_mistakes: (bodyText) => {
        capturedBody = bodyText;
        return Response.json({
          items: [],
          total: 0,
          limit: 10,
          offset: 0,
          server_now: nowIso,
        });
      },
    });
    const token = await signToken();
    const headers = { Authorization: `Bearer ${token}` };

    expect(
      (await app.request('/api/v1/mistakes?limit=51', { headers }, env()))
        .status,
    ).toBe(400);
    expect(
      (await app.request('/api/v1/mistakes?status=bogus', { headers }, env()))
        .status,
    ).toBe(400);
    expect(
      (await app.request('/api/v1/mistakes?extra=1', { headers }, env()))
        .status,
    ).toBe(400);

    const res = await app.request(
      `/api/v1/mistakes?topicId=${topicA}&status=unresolved&minWrongCount=2&limit=10&offset=0`,
      { headers },
      env(),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(JSON.parse(capturedBody)).toEqual({
      p_topic_id: topicA,
      p_status: 'unresolved',
      p_min_wrong_count: 2,
      p_sort: 'last_wrong_desc',
      p_limit: 10,
      p_offset: 0,
    });
  });

  it('physically strips answer key, explanation, and hint inside getMyMistakeDetail when feedback_released is false', async () => {
    mockRpcs(true, {
      get_my_mistake_detail: () =>
        Response.json({
          ...baseRpcDetail,
          feedback_released: false,
          correct_option_id: '00000000-0000-4000-8000-000000531401',
          explanation: 'SHOULD BE STRIPPED',
          hint: 'SHOULD BE STRIPPED',
        }),
    });
    const outcome = await getMyMistakeDetail(env(), 'dummy-token', q1);
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.data.feedbackReleased).toBe(false);
      expect('correctOptionId' in outcome.data).toBe(false);
      expect('explanation' in outcome.data).toBe(false);
      expect('hint' in outcome.data).toBe(false);
    }
  });

  it('maps detail 404, invalid UUID 400, and 503 with problem+json and requestId', async () => {
    mockRpcs(true, {
      get_my_mistake_detail: () =>
        Response.json(
          { code: 'P0002', message: 'mistake not found' },
          { status: 404 },
        ),
    });
    const token = await signToken();
    const headers = { Authorization: `Bearer ${token}` };

    const r400 = await app.request(
      '/api/v1/mistakes/not-a-uuid',
      { headers },
      env(),
    );
    expect(r400.status).toBe(400);
    expect(r400.headers.get('Cache-Control')).toBe('no-store');

    const r404 = await app.request(
      `/api/v1/mistakes/${q1}`,
      { headers },
      env(),
    );
    expect(r404.status).toBe(404);
    expect(r404.headers.get('Cache-Control')).toBe('no-store');
    expect(r404.headers.get('Content-Type')).toContain(
      'application/problem+json',
    );
    const body404 = (await r404.json()) as { requestId: string };
    expect(body404.requestId).toBe(r404.headers.get('X-Request-Id'));

    mockRpcs(true, {
      list_my_mistakes: () =>
        Response.json({ code: 'XX000', message: 'boom' }, { status: 500 }),
    });
    const r503 = await app.request('/api/v1/mistakes', { headers }, env());
    expect(r503.status).toBe(503);
    expect(r503.headers.get('Cache-Control')).toBe('no-store');
  });

  it('validates PATCH /reason (malformed JSON, blank, >500, extra field), 404, and save/clear 200', async () => {
    mockRpcs(true, {
      set_my_mistake_reason: (bodyText) => {
        const parsed = JSON.parse(bodyText) as {
          p_question_id: string;
          p_reason: string | null;
        };
        if (parsed.p_question_id === q5) {
          return Response.json(
            { code: 'P0002', message: 'mistake not found' },
            { status: 404 },
          );
        }
        return Response.json({
          question_id: parsed.p_question_id,
          mistake_reason: parsed.p_reason,
        });
      },
    });
    const token = await signToken();
    const headers = {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    };

    expect(
      (
        await app.request(
          `/api/v1/mistakes/${q1}/reason`,
          { method: 'PATCH', headers, body: '{bad' },
          env(),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await app.request(
          `/api/v1/mistakes/${q1}/reason`,
          { method: 'PATCH', headers, body: JSON.stringify({ reason: '   ' }) },
          env(),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await app.request(
          `/api/v1/mistakes/${q1}/reason`,
          {
            method: 'PATCH',
            headers,
            body: JSON.stringify({ reason: 'a'.repeat(501) }),
          },
          env(),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await app.request(
          `/api/v1/mistakes/${q1}/reason`,
          {
            method: 'PATCH',
            headers,
            body: JSON.stringify({ reason: 'ok', extra: true }),
          },
          env(),
        )
      ).status,
    ).toBe(400);

    const r404 = await app.request(
      `/api/v1/mistakes/${q5}/reason`,
      { method: 'PATCH', headers, body: JSON.stringify({ reason: 'ok' }) },
      env(),
    );
    expect(r404.status).toBe(404);
    expect(r404.headers.get('Cache-Control')).toBe('no-store');

    const rClear = await app.request(
      `/api/v1/mistakes/${q1}/reason`,
      { method: 'PATCH', headers, body: JSON.stringify({ reason: null }) },
      env(),
    );
    expect(rClear.status).toBe(200);
    expect(rClear.headers.get('Cache-Control')).toBe('no-store');
    expect(await rClear.json()).toEqual({
      questionId: q1,
      mistakeReason: null,
    });
  });

  it('exposes mistakes endpoints in OpenAPI spec', async () => {
    const res = await app.request('/api/v1/openapi.json', {}, env());
    expect(res.status).toBe(200);
    const doc = (await res.json()) as { paths: Record<string, unknown> };
    expect(doc.paths['/api/v1/mistakes']).toBeDefined();
    expect(doc.paths['/api/v1/mistakes/{questionId}']).toBeDefined();
    expect(doc.paths['/api/v1/mistakes/{questionId}/reason']).toBeDefined();
    expect(doc.paths['/api/v1/mistakes/review-attempts']).toBeDefined();
  });

  it('creates and replays MISTAKE_REVIEW attempts via POST /api/v1/mistakes/review-attempts (T054.1)', async () => {
    const attemptId = '00000000-0000-4000-8000-000000541901';
    let capturedBody = '';
    let replay = false;
    mockRpcs(true, {
      start_mistake_review_attempt: (bodyText) => {
        capturedBody = bodyText;
        const parsed = JSON.parse(bodyText) as { p_question_ids: string[] };
        if (parsed.p_question_ids.includes(q5)) {
          return Response.json(
            { code: 'P0002', message: 'mistake not found' },
            { status: 404 },
          );
        }
        return Response.json({
          attempt_id: attemptId,
          mode: 'MISTAKE_REVIEW',
          status: 'IN_PROGRESS',
          exam_version_id: null,
          question_count: 2,
          max_score: 2,
          server_now: nowIso,
          is_replay: replay,
        });
      },
    });
    const token = await signToken();
    const headers = {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': 'mr-key-1',
    };

    expect(
      (
        await app.request(
          '/api/v1/mistakes/review-attempts',
          {
            method: 'POST',
            headers,
            body: JSON.stringify({ questionIds: [] }),
          },
          env(),
        )
      ).status,
    ).toBe(400);

    const r404 = await app.request(
      '/api/v1/mistakes/review-attempts',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ questionIds: [q5] }),
      },
      env(),
    );
    expect(r404.status).toBe(404);
    expect(r404.headers.get('Cache-Control')).toBe('no-store');

    const r201 = await app.request(
      '/api/v1/mistakes/review-attempts',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ questionIds: [q1, q2] }),
      },
      env(),
    );
    expect(r201.status).toBe(201);
    expect(r201.headers.get('Cache-Control')).toBe('no-store');
    expect(await r201.json()).toEqual({
      attemptId,
      mode: 'MISTAKE_REVIEW',
      status: 'IN_PROGRESS',
      examVersionId: null,
      questionCount: 2,
      maxScore: 2,
      serverNow: nowIso,
      isReplay: false,
    });
    const payloadSent = JSON.parse(capturedBody) as {
      p_question_ids: string[];
      p_start_key: string;
      p_start_payload_hash: string;
    };
    expect(payloadSent.p_question_ids).toEqual([q1, q2]);
    expect(payloadSent.p_start_key).toBe('mr-key-1');
    expect(payloadSent.p_start_payload_hash).toMatch(/^[0-9a-f]{64}$/);

    replay = true;
    const r200 = await app.request(
      '/api/v1/mistakes/review-attempts',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ questionIds: [q1, q2] }),
      },
      env(),
    );
    expect(r200.status).toBe(200);

    mockRpcs(true, {
      start_mistake_review_attempt: () =>
        Response.json(
          { code: '23505', message: 'idempotency key conflict' },
          { status: 409 },
        ),
    });
    const r409 = await app.request(
      '/api/v1/mistakes/review-attempts',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ questionIds: [q1] }),
      },
      env(),
    );
    expect(r409.status).toBe(409);

    // Dedup + uppercase normalization produce the exact same payload hash.
    const hashes: string[] = [];
    mockRpcs(true, {
      start_mistake_review_attempt: (bodyText) => {
        const parsed = JSON.parse(bodyText) as {
          p_start_payload_hash: string;
        };
        hashes.push(parsed.p_start_payload_hash);
        return Response.json({
          attempt_id: attemptId,
          mode: 'MISTAKE_REVIEW',
          status: 'IN_PROGRESS',
          exam_version_id: null,
          question_count: 2,
          max_score: 2,
          server_now: nowIso,
          is_replay: true,
        });
      },
    });
    expect(
      (
        await app.request(
          '/api/v1/mistakes/review-attempts',
          {
            method: 'POST',
            headers,
            body: JSON.stringify({ questionIds: [q1.toUpperCase(), q2, q1] }),
          },
          env(),
        )
      ).status,
    ).toBe(200);
    expect(hashes[0]).toBe(payloadSent.p_start_payload_hash);

    // > 50 items rejected with 400.
    expect(
      (
        await app.request(
          '/api/v1/mistakes/review-attempts',
          {
            method: 'POST',
            headers,
            body: JSON.stringify({ questionIds: Array(51).fill(q1) }),
          },
          env(),
        )
      ).status,
    ).toBe(400);
  });
});
