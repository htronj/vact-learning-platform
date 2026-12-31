import {
  patchStudyPlanItemResponseSchema,
  problemDetailsSchema,
  studentStudyPlanResponseSchema,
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

const studentId = '00000000-0000-4000-8000-000000491001';
const topicId1 = '00000000-0000-4000-8000-000000491101';
const topicId2 = '00000000-0000-4000-8000-000000491102';
const planId = '00000000-0000-4000-8000-000000491201';
const itemId = '00000000-0000-4000-8000-000000491301';
const recId = '00000000-0000-4000-8000-000000491401';
const serverNow = '2026-12-31T08:00:00.000Z';

const samplePlanPayload = {
  plan: {
    id: planId,
    title: 'Lộ trình 7 ngày hướng tới 900 điểm',
    start_date: '2026-12-31',
    end_date: '2027-01-06',
    status: 'active',
    algorithm_version: 'v1.0.0',
    generated_at: serverNow,
    items: [
      {
        id: itemId,
        topic_id: topicId1,
        topic_name: 'Hình học không gian',
        subject_code: 'math',
        lesson_id: null,
        lesson_title: null,
        task_type: 'theory',
        scheduled_date: '2026-12-31',
        target_questions: 0,
        reason: 'Củng cố nền tảng Hình học không gian.',
        status: 'pending',
      },
    ],
  },
  recommendations: [
    {
      id: recId,
      topic_id: topicId1,
      topic_name: 'Hình học không gian',
      subject_code: 'math',
      recommendation_type: 'priority',
      priority_score: '72.50',
      reason: 'Điểm ưu tiên cao.',
      status: 'active',
      algorithm_version: 'v1.0.0',
      created_at: serverNow,
    },
  ],
  settings: {
    target_score: '900',
    exam_date: '2027-03-30',
    daily_study_minutes: 45,
  },
  server_now: serverNow,
};

const sampleInputsPayload = {
  settings: {
    target_score: 900,
    exam_date: '2027-03-30',
    daily_study_minutes: 45,
  },
  topics: [
    {
      topic_id: topicId1,
      topic_name: 'Hình học không gian',
      subject_code: 'math',
      sort_order: 1,
      importance_score: 90,
      mastery_score: 30,
      last_practiced_at: '2026-12-20T08:00:00.000Z',
    },
    {
      topic_id: topicId2,
      topic_name: 'Đọc hiểu văn bản',
      subject_code: 'vi',
      sort_order: 2,
      importance_score: 70,
      mastery_score: null,
      last_practiced_at: null,
    },
  ],
  server_now: serverNow,
};

describe('T049.3 Study plan API routes', () => {
  let key: Awaited<ReturnType<typeof generateKeyPair>>;
  let jwks: { keys: unknown[] };
  let project: string;

  beforeAll(async () => {
    key = await generateKeyPair('ES256');
    jwks = {
      keys: [
        {
          ...(await exportJWK(key.publicKey)),
          kid: 'test-key-study-plan',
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
      .setProtectedHeader({ alg: 'ES256', kid: 'test-key-study-plan' })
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

  function callApi(
    path: string,
    method: 'GET' | 'POST',
    token?: string,
    body?: unknown,
    rawBody?: string,
    envOverride?: { SUPABASE_URL?: string; SUPABASE_PUBLISHABLE_KEY?: string },
  ) {
    const hasJsonBody = body !== undefined;
    const hasRawBody = rawBody !== undefined;
    return app.request(
      path,
      {
        method,
        headers: {
          ...(hasJsonBody || hasRawBody
            ? { 'Content-Type': 'application/json' }
            : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        ...(hasRawBody
          ? { body: rawBody }
          : hasJsonBody
            ? { body: JSON.stringify(body) }
            : {}),
      },
      {
        SUPABASE_URL: project,
        SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
        ...envOverride,
      },
    );
  }

  it('returns owner study plan and handles null plan with Cache-Control: no-store for GET', async () => {
    const token = await signToken(studentId);
    mockRpcs(true, {
      get_my_study_plan: () => Response.json(samplePlanPayload),
    });

    const res = await callApi('/api/v1/study-plan', 'GET', token);
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const parsed = studentStudyPlanResponseSchema.parse(await res.json());
    expect(parsed.plan?.id).toBe(planId);
    expect(parsed.recommendations[0].priorityScore).toBe(72.5);
    expect(parsed.settings.targetScore).toBe(900);

    vi.restoreAllMocks();
    mockRpcs(true, {
      get_my_study_plan: () =>
        Response.json({
          plan: null,
          recommendations: [],
          settings: {
            target_score: null,
            exam_date: null,
            daily_study_minutes: null,
          },
          server_now: serverNow,
        }),
    });
    const emptyRes = await callApi('/api/v1/study-plan', 'GET', token);
    expect(emptyRes.status).toBe(200);
    const emptyParsed = studentStudyPlanResponseSchema.parse(
      await emptyRes.json(),
    );
    expect(emptyParsed.plan).toBeNull();
    expect(emptyParsed.recommendations).toEqual([]);
  });

  it('generates and persists a 7-day study plan with explicit or omitted body', async () => {
    const token = await signToken(studentId);
    let capturedBody: {
      p_title?: string;
      p_start_date?: string;
      p_end_date?: string;
      p_items?: unknown[];
      p_recommendations?: unknown[];
    } | null = null;

    mockRpcs(true, {
      get_study_plan_inputs: () => Response.json(sampleInputsPayload),
      save_my_study_plan: (bodyText) => {
        capturedBody = JSON.parse(bodyText);
        return Response.json(samplePlanPayload);
      },
    });

    const res = await callApi('/api/v1/study-plan/generate', 'POST', token, {
      startDate: '2026-12-31',
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(capturedBody).not.toBeNull();
    expect(capturedBody!.p_start_date).toBe('2026-12-31');
    expect(capturedBody!.p_end_date).toBe('2027-01-06');
    expect(capturedBody!.p_items).toHaveLength(7);
    expect(capturedBody!.p_recommendations).toHaveLength(2);
    expect(
      studentStudyPlanResponseSchema.parse(await res.json()).plan?.id,
    ).toBe(planId);

    const noBodyRes = await callApi(
      '/api/v1/study-plan/generate',
      'POST',
      token,
    );
    expect(noBodyRes.status).toBe(200);
    expect(noBodyRes.headers.get('Cache-Control')).toBe('no-store');

    vi.restoreAllMocks();
    let tzCaptured: { p_start_date?: string; p_end_date?: string } | null =
      null;
    mockRpcs(true, {
      get_study_plan_inputs: () =>
        Response.json({
          ...sampleInputsPayload,
          settings: {
            ...sampleInputsPayload.settings,
            exam_date: '2027-01-03',
            time_zone: 'Asia/Ho_Chi_Minh',
          },
          server_now: '2026-12-31T18:30:00.000Z',
        }),
      save_my_study_plan: (bodyText) => {
        tzCaptured = JSON.parse(bodyText);
        return Response.json(samplePlanPayload);
      },
    });
    const tzRes = await callApi('/api/v1/study-plan/generate', 'POST', token);
    expect(tzRes.status).toBe(200);
    expect(tzCaptured!.p_start_date).toBe('2027-01-01');
    expect(tzCaptured!.p_end_date).toBe('2027-01-03');

    // West-of-UTC rollover and invalid time_zone normalization on response.
    vi.restoreAllMocks();
    let laCaptured: { p_start_date?: string } | null = null;
    mockRpcs(true, {
      get_study_plan_inputs: () =>
        Response.json({
          ...sampleInputsPayload,
          settings: {
            ...sampleInputsPayload.settings,
            time_zone: 'America/Los_Angeles',
          },
          server_now: '2026-12-31T18:30:00.000Z',
        }),
      save_my_study_plan: (bodyText) => {
        laCaptured = JSON.parse(bodyText);
        return Response.json({
          ...samplePlanPayload,
          settings: {
            ...samplePlanPayload.settings,
            time_zone: 'Invalid/Zone',
          },
        });
      },
    });
    const laRes = await callApi('/api/v1/study-plan/generate', 'POST', token);
    expect(laRes.status).toBe(200);
    expect(laCaptured!.p_start_date).toBe('2026-12-31');
    expect(
      studentStudyPlanResponseSchema.parse(await laRes.json()).settings
        .timeZone,
    ).toBe('Asia/Ho_Chi_Minh');
  });

  it('enforces 401 unauthenticated, 403 unauthorized role, and RPC 42501 -> 403', async () => {
    expect((await callApi('/api/v1/study-plan', 'GET')).status).toBe(401);
    expect((await callApi('/api/v1/study-plan/generate', 'POST')).status).toBe(
      401,
    );

    const token = await signToken(studentId);
    mockRpcs(false, {});
    const forbiddenGet = await callApi('/api/v1/study-plan', 'GET', token);
    expect(forbiddenGet.status).toBe(403);
    expect(forbiddenGet.headers.get('Cache-Control')).toBe('no-store');
    const getProblem = problemDetailsSchema.parse(await forbiddenGet.json());
    expect(getProblem.requestId).toBe(forbiddenGet.headers.get('X-Request-Id'));

    const forbiddenPost = await callApi(
      '/api/v1/study-plan/generate',
      'POST',
      token,
      {},
    );
    expect(forbiddenPost.status).toBe(403);
    expect(forbiddenPost.headers.get('Cache-Control')).toBe('no-store');

    vi.restoreAllMocks();
    mockRpcs(true, {
      get_my_study_plan: () =>
        Response.json({ code: '42501', message: 'forbidden' }, { status: 403 }),
      get_study_plan_inputs: () =>
        Response.json({ code: '42501', message: 'forbidden' }, { status: 403 }),
    });
    expect((await callApi('/api/v1/study-plan', 'GET', token)).status).toBe(
      403,
    );
    expect(
      (await callApi('/api/v1/study-plan/generate', 'POST', token, {})).status,
    ).toBe(403);
  });

  it('rejects invalid date, out-of-range year, extra field, and malformed JSON with 400 problem+json', async () => {
    const token = await signToken(studentId);
    mockRpcs(true, {});

    for (const payload of [
      { startDate: 'not-a-date' },
      { startDate: '9999-12-30' },
      { startDate: '2026-12-31', unexpected: true },
    ]) {
      const res = await callApi(
        '/api/v1/study-plan/generate',
        'POST',
        token,
        payload,
      );
      expect(res.status).toBe(400);
      expect(res.headers.get('Content-Type')).toContain(
        'application/problem+json',
      );
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      const problem = problemDetailsSchema.parse(await res.json());
      expect(problem.code).toBe('INVALID_STUDY_PLAN_REQUEST');
      expect(problem.requestId).toBe(res.headers.get('X-Request-Id'));
    }

    const malformedJson = await callApi(
      '/api/v1/study-plan/generate',
      'POST',
      token,
      undefined,
      '{bad-json',
    );
    expect(malformedJson.status).toBe(400);
    expect(malformedJson.headers.get('Cache-Control')).toBe('no-store');
  });

  it('fails closed with 503 on malformed RPC payloads (incl. priority_score > 100), maps 22023->400 & 23505->409, and handles missing env', async () => {
    const token = await signToken(studentId);
    mockRpcs(true, {
      get_my_study_plan: () => Response.json({ invalid: true }),
    });
    const malformedGet = await callApi('/api/v1/study-plan', 'GET', token);
    expect(malformedGet.status).toBe(503);
    expect(malformedGet.headers.get('Cache-Control')).toBe('no-store');
    expect(
      problemDetailsSchema.parse(await malformedGet.json()).requestId,
    ).toBe(malformedGet.headers.get('X-Request-Id'));

    vi.restoreAllMocks();
    mockRpcs(true, {
      get_my_study_plan: () =>
        Response.json({
          ...samplePlanPayload,
          recommendations: [
            {
              ...samplePlanPayload.recommendations[0],
              priority_score: 150,
            },
          ],
        }),
    });
    const outOfRangeScore = await callApi('/api/v1/study-plan', 'GET', token);
    expect(outOfRangeScore.status).toBe(503);
    expect(outOfRangeScore.headers.get('Cache-Control')).toBe('no-store');

    vi.restoreAllMocks();
    mockRpcs(true, {
      get_study_plan_inputs: () => Response.json({ broken: true }),
    });
    const badInputs = await callApi(
      '/api/v1/study-plan/generate',
      'POST',
      token,
      {},
    );
    expect(badInputs.status).toBe(503);

    vi.restoreAllMocks();
    mockRpcs(true, {
      get_study_plan_inputs: () => Response.json(sampleInputsPayload),
      save_my_study_plan: () =>
        Response.json(
          { code: '22023', message: 'invalid study plan payload' },
          { status: 400 },
        ),
    });
    const invalidRpc = await callApi(
      '/api/v1/study-plan/generate',
      'POST',
      token,
      {},
    );
    expect(invalidRpc.status).toBe(400);
    expect(invalidRpc.headers.get('Cache-Control')).toBe('no-store');

    vi.restoreAllMocks();
    mockRpcs(true, {
      get_study_plan_inputs: () => Response.json(sampleInputsPayload),
      save_my_study_plan: () =>
        Response.json(
          { code: '23505', message: 'duplicate slot' },
          { status: 409 },
        ),
    });
    const conflictRpc = await callApi(
      '/api/v1/study-plan/generate',
      'POST',
      token,
      {},
    );
    expect(conflictRpc.status).toBe(409);
    expect(conflictRpc.headers.get('Cache-Control')).toBe('no-store');

    vi.restoreAllMocks();
    mockRpcs(true, {});
    const missingEnv = await callApi(
      '/api/v1/study-plan',
      'GET',
      token,
      undefined,
      undefined,
      { SUPABASE_PUBLISHABLE_KEY: '' },
    );
    expect(missingEnv.status).toBe(503);
    expect(missingEnv.headers.get('Cache-Control')).toBe('no-store');
  });

  it('documents study plan routes in OpenAPI', async () => {
    const res = await app.request('/api/v1/openapi.json');
    expect(res.status).toBe(200);
    const doc = (await res.json()) as {
      paths: Record<string, { get?: unknown; post?: unknown; patch?: unknown }>;
    };
    expect(doc.paths['/api/v1/study-plan']?.get).toBeDefined();
    expect(doc.paths['/api/v1/study-plan/generate']?.post).toBeDefined();
    expect(doc.paths['/api/v1/study-plan/items/{id}']?.patch).toBeDefined();
  });

  it('handles T049.5 PATCH /api/v1/study-plan/items/{id} with fail-closed auth, non-leakage, exact RPC args, validation, 404, 409, and 503', async () => {
    const patchPath = `/api/v1/study-plan/items/${itemId}`;
    const callPatch = (
      body: unknown,
      token?: string,
      rawBody?: string,
      path = patchPath,
      envOverride?: {
        SUPABASE_URL?: string;
        SUPABASE_PUBLISHABLE_KEY?: string;
      },
    ) =>
      app.request(
        path,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: rawBody !== undefined ? rawBody : JSON.stringify(body),
        },
        {
          SUPABASE_URL: project,
          SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
          ...envOverride,
        },
      );

    const expectProblem = async (res: Response, status: number) => {
      expect(res.status).toBe(status);
      expect(res.headers.get('Content-Type')).toContain(
        'application/problem+json',
      );
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      const problem = problemDetailsSchema.parse(await res.json());
      expect(problem.requestId).toBe(res.headers.get('X-Request-Id'));
      return problem;
    };

    expect((await callPatch({ targetQuestions: 15 })).status).toBe(401);

    const token = await signToken(studentId);
    mockRpcs(false, {});
    await expectProblem(await callPatch({ targetQuestions: 15 }, token), 403);

    vi.restoreAllMocks();
    mockRpcs(true, {
      update_study_plan_item: () =>
        Response.json(
          {
            code: '42501',
            message: 'teacher class scope verification pending T060.2',
          },
          { status: 403 },
        ),
    });
    const teacherPending = await callPatch({ targetQuestions: 15 }, token);
    const teacherProblem = await expectProblem(teacherPending, 403);
    expect(JSON.stringify(teacherProblem)).not.toContain('T060.2');

    vi.restoreAllMocks();
    let capturedPatchArgs: Record<string, unknown> | null = null;
    mockRpcs(true, {
      update_study_plan_item: (bodyText) => {
        capturedPatchArgs = JSON.parse(bodyText);
        return Response.json({ item: samplePlanPayload.plan.items[0] });
      },
    });
    const okRes = await callPatch(
      { targetQuestions: 15, reason: '  Adjusted  ' },
      token,
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get('Cache-Control')).toBe('no-store');
    expect(
      patchStudyPlanItemResponseSchema.parse(await okRes.json()).item.id,
    ).toBe(itemId);
    expect(capturedPatchArgs).toEqual({
      p_item_id: itemId,
      p_target_questions: 15,
      p_reason: 'Adjusted',
    });

    await expectProblem(
      await callPatch(
        { targetQuestions: 10 },
        token,
        undefined,
        '/api/v1/study-plan/items/not-a-uuid',
      ),
      400,
    );

    for (const badBody of [
      {},
      { targetQuestions: -1 },
      { targetQuestions: 1.5 },
      { targetQuestions: 501 },
      { reason: '   ' },
      { reason: 'a'.repeat(1001) },
      { taskType: 'invalid' },
      { status: 'invalid' },
      { scheduledDate: '2019-12-31' },
      { scheduledDate: '9999-12-30' },
      { targetQuestions: null },
      { targetQuestions: 10, extra: true },
    ]) {
      await expectProblem(await callPatch(badBody, token), 400);
    }

    await expectProblem(await callPatch(undefined, token, '{broken'), 400);

    vi.restoreAllMocks();
    mockRpcs(true, {
      update_study_plan_item: () =>
        Response.json({ code: '22023', message: 'invalid' }, { status: 400 }),
    });
    await expectProblem(await callPatch({ targetQuestions: 12 }, token), 400);

    vi.restoreAllMocks();
    mockRpcs(true, {
      update_study_plan_item: () =>
        Response.json({ code: 'P0002', message: 'not found' }, { status: 404 }),
    });
    await expectProblem(await callPatch({ targetQuestions: 12 }, token), 404);

    vi.restoreAllMocks();
    mockRpcs(true, {
      update_study_plan_item: () =>
        Response.json({ code: '23505', message: 'conflict' }, { status: 409 }),
    });
    await expectProblem(await callPatch({ targetQuestions: 12 }, token), 409);

    vi.restoreAllMocks();
    mockRpcs(true, {
      update_study_plan_item: () => Response.json({ invalid: true }),
    });
    await expectProblem(await callPatch({ targetQuestions: 12 }, token), 503);

    vi.restoreAllMocks();
    mockRpcs(true, {});
    await expectProblem(
      await callPatch({ targetQuestions: 12 }, token, undefined, patchPath, {
        SUPABASE_PUBLISHABLE_KEY: '',
      }),
      503,
    );
  });
});
