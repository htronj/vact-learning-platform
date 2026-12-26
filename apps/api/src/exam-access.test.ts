import {
  examDetailResponseSchema,
  listExamsResponseSchema,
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
const teacherId = '00000000-0000-4000-8000-000000000003';
const examId = '00000000-0000-4000-8000-000000313401';
const versionId = '00000000-0000-4000-8000-000000313501';
const sectionId = '00000000-0000-4000-8000-000000313601';
const subjectId = '00000000-0000-4000-8000-000000001001';
const eqId = '00000000-0000-4000-8000-000000313701';
const qId = '00000000-0000-4000-8000-000000313201';
const qvId = '00000000-0000-4000-8000-000000313301';
const opt1Id = '00000000-0000-4000-8000-000000313311';
const opt2Id = '00000000-0000-4000-8000-000000313312';
const gvId = '00000000-0000-4000-8000-000000313111';

const forbiddenKeys = new Set([
  'correctOptionId',
  'correct_option_id',
  'explanation',
  'hint',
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

describe('T031.3 exam list and safe detail API', () => {
  let key: Awaited<ReturnType<typeof generateKeyPair>>;
  let jwks: { keys: unknown[] };
  let project: string;
  let listRpcResponse: Response;
  let detailRpcResponse: Response;
  let lastRpcCall: { path: string; auth: string | null; body: unknown } | null;

  beforeAll(async () => {
    key = await generateKeyPair('ES256');
    jwks = {
      keys: [
        {
          ...(await exportJWK(key.publicKey)),
          kid: 'test-key-exam-access',
          alg: 'ES256',
          use: 'sig',
        },
      ],
    };
  });

  beforeEach(() => {
    project = `https://ea-${crypto.randomUUID()}.supabase.co`;
    lastRpcCall = null;
    listRpcResponse = Response.json([
      {
        exam_id: examId,
        title: 'Đề thi thử mẫu',
        description: null,
        exam_type: 'full_mock',
        status: 'published',
        created_by: teacherId,
        created_at: '2026-12-29T00:00:00.000Z',
        updated_at: '2026-12-29T00:00:00.000Z',
        version_id: versionId,
        version_no: 1,
        version_status: 'published',
        duration_minutes: 45,
        scoring_method: 'vact_standard',
        published_at: '2026-12-29T00:05:00.000Z',
        section_count: 1,
        question_count: 1,
        total_points: '10.00',
        total_count: 1,
      },
    ]);
    detailRpcResponse = Response.json({
      exam_id: examId,
      title: 'Đề thi thử mẫu',
      description: null,
      exam_type: 'full_mock',
      status: 'published',
      created_by: teacherId,
      created_at: '2026-12-29T00:00:00.000Z',
      updated_at: '2026-12-29T00:00:00.000Z',
      version_id: versionId,
      version_no: 1,
      version_status: 'published',
      duration_minutes: 45,
      scoring_method: 'vact_standard',
      published_at: '2026-12-29T00:05:00.000Z',
      section_count: 1,
      question_count: 1,
      total_points: '10.00',
      sections: [
        {
          id: sectionId,
          subject_id: subjectId,
          subject_code: 'math',
          subject_name: 'Toán',
          title: 'Phần Toán',
          sort_order: 1,
          questions: [
            {
              id: eqId,
              question_version_id: qvId,
              question_id: qId,
              content: '2 + 2 = ?',
              difficulty: 'easy',
              estimated_seconds: 60,
              points: '10.00',
              sort_order: 1,
              group_version_id: gvId,
              group_title: 'Cụm dữ kiện',
              group_content: 'Nội dung chung',
              options: [
                { id: opt1Id, content: '4', sort_order: 1 },
                { id: opt2Id, content: '5', sort_order: 2 },
              ],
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
      .setProtectedHeader({ alg: 'ES256', kid: 'test-key-exam-access' })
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
      if (url.endsWith('/rest/v1/rpc/list_exams')) {
        lastRpcCall = {
          path: '/rest/v1/rpc/list_exams',
          auth: headers.get('Authorization'),
          body: JSON.parse(String(init?.body ?? '{}')),
        };
        return listRpcResponse.clone();
      }
      if (url.endsWith('/rest/v1/rpc/get_exam_detail')) {
        lastRpcCall = {
          path: '/rest/v1/rpc/get_exam_detail',
          auth: headers.get('Authorization'),
          body: JSON.parse(String(init?.body ?? '{}')),
        };
        return detailRpcResponse.clone();
      }
      return new Response('unexpected', { status: 500 });
    });
  }

  function get(path: string, token?: string) {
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

  it('lists exams with pagination, Bearer forwarding, and no-store', async () => {
    mockSupabase();
    const token = await signToken(studentId);
    const res = await get(
      '/api/v1/exams?limit=10&offset=0&status=published',
      token,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(lastRpcCall).toEqual({
      path: '/rest/v1/rpc/list_exams',
      auth: `Bearer ${token}`,
      body: { p_status: 'published', p_limit: 10, p_offset: 0 },
    });
    const body = listExamsResponseSchema.parse(await res.json());
    expect(body.total).toBe(1);
    expect(body.items[0]?.examId).toBe(examId);
    expect(body.items[0]?.totalPoints).toBe(10);
  });

  it('returns safe exam detail DTO with zero secret keys and forwards versionId', async () => {
    mockSupabase();
    const token = await signToken(studentId);
    const res = await get(
      `/api/v1/exams/${examId}?versionId=${versionId}`,
      token,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(lastRpcCall).toEqual({
      path: '/rest/v1/rpc/get_exam_detail',
      auth: `Bearer ${token}`,
      body: { p_exam_id: examId, p_version_id: versionId },
    });
    const raw = await res.json();
    expect(collectForbiddenKeys(raw)).toEqual([]);
    const parsed = examDetailResponseSchema.parse(raw);
    expect(parsed.sections[0]?.questions[0]?.options).toHaveLength(2);
    expect(parsed.sections[0]?.questions[0]?.groupTitle).toBe('Cụm dữ kiện');
  });

  it('exposes GET /api/v1/exams and GET /api/v1/exams/{examId} in OpenAPI', async () => {
    const res = await app.request('/api/v1/openapi.json');
    expect(res.status).toBe(200);
    const doc = (await res.json()) as {
      paths: Record<string, Record<string, unknown>>;
    };
    expect(doc.paths['/api/v1/exams']?.get).toBeTruthy();
    expect(doc.paths['/api/v1/exams/{examId}']?.get).toBeTruthy();
  });

  it('rejects unauthenticated requests (401) and invalid query/path params (400)', async () => {
    mockSupabase();
    expect((await get('/api/v1/exams')).status).toBe(401);
    expect((await get(`/api/v1/exams/${examId}`)).status).toBe(401);

    const token = await signToken(studentId);
    for (const badPath of [
      '/api/v1/exams?limit=0',
      '/api/v1/exams?limit=51',
      '/api/v1/exams?limit=1.5',
      '/api/v1/exams?limit=1e1',
      '/api/v1/exams?offset=',
      '/api/v1/exams?offset=-1',
      '/api/v1/exams?status=bogus',
      '/api/v1/exams/not-a-uuid',
      `/api/v1/exams/${examId}?versionId=not-a-uuid`,
    ]) {
      const res = await get(badPath, token);
      expect(res.status).toBe(400);
      expect(res.headers.get('Content-Type')).toContain(
        'application/problem+json',
      );
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      const body = problemDetailsSchema.parse(await res.json());
      expect(body.code).toBe('INVALID_EXAM_INPUT');
      expect(body.requestId).toBe(res.headers.get('X-Request-Id'));
    }
  });

  it('probes total_count when offset exceeds total rows and handles empty/default queries', async () => {
    vi.restoreAllMocks();
    const calls: unknown[] = [];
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
      if (url.endsWith('/rest/v1/rpc/list_exams')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          p_offset?: number;
        };
        calls.push(body);
        if (body.p_offset === 50) {
          return Response.json([]);
        }
        return listRpcResponse.clone();
      }
      return new Response('unexpected', { status: 500 });
    });

    const token = await signToken(studentId);
    const outOfRangeRes = await get('/api/v1/exams?limit=10&offset=50', token);
    expect(outOfRangeRes.status).toBe(200);
    const outOfRangeBody = listExamsResponseSchema.parse(
      await outOfRangeRes.json(),
    );
    expect(outOfRangeBody).toEqual({
      items: [],
      total: 1,
      limit: 10,
      offset: 50,
    });
    expect(calls).toEqual([
      { p_limit: 10, p_offset: 50 },
      { p_limit: 1, p_offset: 0 },
    ]);

    calls.length = 0;
    const defaultRes = await get('/api/v1/exams', token);
    expect(defaultRes.status).toBe(200);
    expect(calls).toEqual([{ p_limit: 20, p_offset: 0 }]);
  });

  it('fails closed with 503 if list_exams leaks unexpected column', async () => {
    mockSupabase();
    const token = await signToken(studentId);
    const leakyList = (await listRpcResponse.clone().json()) as Record<
      string,
      unknown
    >[];
    leakyList[0]!.correct_option_id = opt1Id;
    listRpcResponse = Response.json(leakyList);

    const res = await get('/api/v1/exams', token);
    expect(res.status).toBe(503);
    expect(res.headers.get('Content-Type')).toContain(
      'application/problem+json',
    );
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(problemDetailsSchema.parse(await res.json()).code).toBe(
      'EXAMS_UNAVAILABLE',
    );
  });

  it('maps P0002 to 404 (Student draft) and 42501 to 403 (other Teacher draft)', async () => {
    mockSupabase();
    const studentToken = await signToken(studentId);
    detailRpcResponse = Response.json(
      { code: 'P0002', message: 'exam not found' },
      { status: 400 },
    );
    const notFoundRes = await get(`/api/v1/exams/${examId}`, studentToken);
    expect(notFoundRes.status).toBe(404);
    expect(problemDetailsSchema.parse(await notFoundRes.json()).code).toBe(
      'EXAM_NOT_FOUND',
    );

    const teacherToken = await signToken(teacherId);
    detailRpcResponse = Response.json(
      { code: '42501', message: 'cannot view another teacher draft exam' },
      { status: 400 },
    );
    const forbiddenRes = await get(`/api/v1/exams/${examId}`, teacherToken);
    expect(forbiddenRes.status).toBe(403);
    expect(problemDetailsSchema.parse(await forbiddenRes.json()).code).toBe(
      'EXAM_FORBIDDEN',
    );
  });

  it('fails closed with 503 if RPC payload leaks unexpected secret field', async () => {
    mockSupabase();
    const token = await signToken(studentId);
    const leakyPayload = (await detailRpcResponse.clone().json()) as {
      sections: { questions: Record<string, unknown>[] }[];
    };
    leakyPayload.sections[0]!.questions[0]!.correct_option_id = opt1Id;
    detailRpcResponse = Response.json(leakyPayload);

    const res = await get(`/api/v1/exams/${examId}`, token);
    expect(res.status).toBe(503);
    expect(problemDetailsSchema.parse(await res.json()).code).toBe(
      'EXAMS_UNAVAILABLE',
    );
  });
});
