import {
  createExamVersionResponseSchema,
  problemDetailsSchema,
  publishExamResponseSchema,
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

type Role = 'Student' | 'Teacher' | 'Admin';

const teacherId = '00000000-0000-4000-8000-000000000003';
const adminId = '00000000-0000-4000-8000-000000031202';
const studentId = '00000000-0000-4000-8000-000000000001';
const examId = '00000000-0000-4000-8000-000000312401';
const versionId = '00000000-0000-4000-8000-000000312501';
const version2Id = '00000000-0000-4000-8000-000000312599';

describe('T031.2 exam publish and version clone API', () => {
  let key: Awaited<ReturnType<typeof generateKeyPair>>;
  let jwks: { keys: unknown[] };
  let project: string;
  let publishRpcResponse: Response;
  let versionRpcResponse: Response;
  let lastRpcCall: { path: string; auth: string | null; body: unknown } | null;

  beforeAll(async () => {
    key = await generateKeyPair('ES256');
    jwks = {
      keys: [
        {
          ...(await exportJWK(key.publicKey)),
          kid: 'test-key-exam-pub',
          alg: 'ES256',
          use: 'sig',
        },
      ],
    };
  });

  beforeEach(() => {
    project = `https://ex-${crypto.randomUUID()}.supabase.co`;
    lastRpcCall = null;
    publishRpcResponse = Response.json([
      {
        exam_id: examId,
        exam_version_id: versionId,
        version_no: 1,
        version_status: 'published',
        exam_status: 'published',
        published_at: '2026-12-29T00:00:00.000Z',
        section_count: 4,
        question_count: 36,
        total_points: '360.00',
      },
    ]);
    versionRpcResponse = Response.json([
      {
        exam_id: examId,
        exam_version_id: version2Id,
        version_no: 2,
        version_status: 'draft',
        source_version_id: versionId,
      },
    ]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function signToken(userId: string) {
    return new SignJWT({ sub: userId, role: 'authenticated' })
      .setProtectedHeader({ alg: 'ES256', kid: 'test-key-exam-pub' })
      .setIssuer(`${project}/auth/v1`)
      .setAudience('authenticated')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(key.privateKey);
  }

  function mockSupabase(role: Role, rpcCalled?: { count: number }) {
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
      if (url.endsWith('/rest/v1/rpc/has_current_role')) {
        const parsed = JSON.parse(String(init?.body ?? '{}')) as {
          role_name?: string;
        };
        return Response.json(parsed.role_name === role);
      }
      if (url.endsWith('/rest/v1/rpc/publish_exam')) {
        if (rpcCalled) rpcCalled.count += 1;
        lastRpcCall = {
          path: '/rest/v1/rpc/publish_exam',
          auth: headers.get('Authorization'),
          body: JSON.parse(String(init?.body ?? '{}')),
        };
        return publishRpcResponse.clone();
      }
      if (url.endsWith('/rest/v1/rpc/create_exam_version')) {
        if (rpcCalled) rpcCalled.count += 1;
        lastRpcCall = {
          path: '/rest/v1/rpc/create_exam_version',
          auth: headers.get('Authorization'),
          body: JSON.parse(String(init?.body ?? '{}')),
        };
        return versionRpcResponse.clone();
      }
      return new Response('unexpected', { status: 500 });
    });
  }

  function post(path: string, token?: string) {
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    return app.request(
      path,
      { method: 'POST', headers },
      {
        SUPABASE_URL: project,
        SUPABASE_PUBLISHABLE_KEY: 'publishable-test-key',
      },
    );
  }

  it('publishes an exam (200) and clones a draft version (201) with Bearer forwarding and no-store', async () => {
    mockSupabase('Teacher');
    const token = await signToken(teacherId);

    const pubRes = await post(`/api/v1/admin/exams/${examId}/publish`, token);
    expect(pubRes.status).toBe(200);
    expect(pubRes.headers.get('Cache-Control')).toBe('no-store');
    expect(pubRes.headers.get('X-Request-Id')).toBeTruthy();
    expect(lastRpcCall).toEqual({
      path: '/rest/v1/rpc/publish_exam',
      auth: `Bearer ${token}`,
      body: { p_exam_id: examId },
    });
    expect(publishExamResponseSchema.parse(await pubRes.json())).toEqual({
      examId,
      examVersionId: versionId,
      versionNo: 1,
      versionStatus: 'published',
      examStatus: 'published',
      publishedAt: '2026-12-29T00:00:00.000Z',
      sectionCount: 4,
      questionCount: 36,
      totalPoints: 360,
    });

    const verRes = await post(`/api/v1/admin/exams/${examId}/versions`, token);
    expect(verRes.status).toBe(201);
    expect(verRes.headers.get('Cache-Control')).toBe('no-store');
    expect(lastRpcCall).toEqual({
      path: '/rest/v1/rpc/create_exam_version',
      auth: `Bearer ${token}`,
      body: { p_exam_id: examId },
    });
    expect(createExamVersionResponseSchema.parse(await verRes.json())).toEqual({
      examId,
      examVersionId: version2Id,
      versionNo: 2,
      versionStatus: 'draft',
      sourceVersionId: versionId,
    });
  });

  it('allows Admin to publish an exam', async () => {
    mockSupabase('Admin');
    const token = await signToken(adminId);
    const res = await post(`/api/v1/admin/exams/${examId}/publish`, token);
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('exposes both endpoints in /api/v1/openapi.json', async () => {
    const res = await app.request('/api/v1/openapi.json');
    expect(res.status).toBe(200);
    const doc = (await res.json()) as {
      paths: Record<string, Record<string, unknown>>;
    };
    expect(
      doc.paths['/api/v1/admin/exams/{examId}/publish']?.post,
    ).toBeTruthy();
    expect(
      doc.paths['/api/v1/admin/exams/{examId}/versions']?.post,
    ).toBeTruthy();
  });

  it('returns 401 without token and 403 for Student before calling RPC', async () => {
    const rpcCalled = { count: 0 };
    mockSupabase('Student', rpcCalled);

    const unauthRes = await post(`/api/v1/admin/exams/${examId}/publish`);
    expect(unauthRes.status).toBe(401);
    expect(unauthRes.headers.get('Content-Type')).toContain(
      'application/problem+json',
    );
    expect(unauthRes.headers.get('Cache-Control')).toBe('no-store');

    const studentToken = await signToken(studentId);
    const pubForbidden = await post(
      `/api/v1/admin/exams/${examId}/publish`,
      studentToken,
    );
    expect(pubForbidden.status).toBe(403);
    expect(pubForbidden.headers.get('Cache-Control')).toBe('no-store');
    expect(
      (await post(`/api/v1/admin/exams/${examId}/versions`, studentToken))
        .status,
    ).toBe(403);
    expect(rpcCalled.count).toBe(0);
  });

  it('returns 400 on invalid UUID with matching X-Request-Id and problem+json', async () => {
    mockSupabase('Teacher');
    const teacherToken = await signToken(teacherId);
    const badRes = await post(
      '/api/v1/admin/exams/not-a-uuid/publish',
      teacherToken,
    );
    expect(badRes.status).toBe(400);
    expect(badRes.headers.get('Content-Type')).toContain(
      'application/problem+json',
    );
    expect(badRes.headers.get('Cache-Control')).toBe('no-store');
    const body = problemDetailsSchema.parse(await badRes.json());
    expect(body.code).toBe('INVALID_EXAM_INPUT');
    expect(body.requestId).toBe(badRes.headers.get('X-Request-Id'));
  });

  it.each([
    ['42501', 'cannot publish another teacher exam', 403, 'EXAM_FORBIDDEN'],
    ['P0002', 'exam not found', 404, 'EXAM_NOT_FOUND'],
    ['23505', 'duplicate key value', 409, 'EXAM_ACTIVE_DRAFT_EXISTS'],
    ['55000', 'archived exams cannot be published', 409, 'EXAM_ARCHIVED'],
    ['55000', 'no draft exam version to publish', 409, 'EXAM_NO_DRAFT_VERSION'],
    [
      '55000',
      'exam already has an active draft version',
      409,
      'EXAM_ACTIVE_DRAFT_EXISTS',
    ],
    ['55000', 'unknown future state conflict', 409, 'EXAM_PUBLISH_CONFLICT'],
    [
      '55000',
      'exam version must have at least one section',
      422,
      'EXAM_EMPTY_SECTIONS',
    ],
    [
      '55000',
      'exam section must have at least one question',
      422,
      'EXAM_EMPTY_SECTION_QUESTIONS',
    ],
    [
      '55000',
      'exam contains unpublished question version',
      422,
      'EXAM_UNPUBLISHED_QUESTION',
    ],
    [
      '55000',
      'exam contains unpublished question group version',
      422,
      'EXAM_UNPUBLISHED_GROUP',
    ],
    [
      '55000',
      'exam version contains duplicate question',
      422,
      'EXAM_DUPLICATE_QUESTION',
    ],
    [
      '55000',
      'exam question subject does not match section subject',
      422,
      'EXAM_SUBJECT_MISMATCH',
    ],
    ['08006', 'secret db details', 503, 'EXAMS_UNAVAILABLE'],
  ] as const)(
    'maps publish RPC error %s "%s" to HTTP %i %s',
    async (pgCode, pgMessage, expectedStatus, expectedCode) => {
      mockSupabase('Teacher');
      const token = await signToken(teacherId);
      publishRpcResponse = Response.json(
        { code: pgCode, message: pgMessage },
        { status: expectedStatus >= 500 ? 500 : 400 },
      );

      const res = await post(`/api/v1/admin/exams/${examId}/publish`, token);
      expect(res.status).toBe(expectedStatus);
      expect(res.headers.get('Content-Type')).toContain(
        'application/problem+json',
      );
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      const body = problemDetailsSchema.parse(await res.json());
      expect(body.code).toBe(expectedCode);
      expect(body.requestId).toBe(res.headers.get('X-Request-Id'));
      if (expectedCode === 'EXAMS_UNAVAILABLE') {
        expect(body.title).toBe('Exams temporarily unavailable');
      }
    },
  );

  it.each([
    ['42501', 'cannot version another teacher exam', 403, 'EXAM_FORBIDDEN'],
    ['P0002', 'exam not found', 404, 'EXAM_NOT_FOUND'],
    ['55000', 'archived exams cannot be versioned', 409, 'EXAM_ARCHIVED'],
    [
      '55000',
      'exam already has an active draft version',
      409,
      'EXAM_ACTIVE_DRAFT_EXISTS',
    ],
    [
      '55000',
      'no published exam version to clone',
      409,
      'EXAM_NO_PUBLISHED_VERSION',
    ],
    [
      '55000',
      'exam version must have at least one section',
      503,
      'EXAMS_UNAVAILABLE',
    ],
    ['08006', 'secret db details', 503, 'EXAMS_UNAVAILABLE'],
  ] as const)(
    'maps create_exam_version RPC error %s "%s" to HTTP %i %s',
    async (pgCode, pgMessage, expectedStatus, expectedCode) => {
      mockSupabase('Teacher');
      const token = await signToken(teacherId);
      versionRpcResponse = Response.json(
        { code: pgCode, message: pgMessage },
        { status: expectedStatus >= 500 ? 500 : 400 },
      );

      const res = await post(`/api/v1/admin/exams/${examId}/versions`, token);
      expect(res.status).toBe(expectedStatus);
      expect(res.headers.get('Content-Type')).toContain(
        'application/problem+json',
      );
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      const body = problemDetailsSchema.parse(await res.json());
      expect(body.code).toBe(expectedCode);
      if (expectedCode === 'EXAMS_UNAVAILABLE') {
        expect(body.title).toBe('Exams temporarily unavailable');
      }
    },
  );

  it('returns 503 on missing env, malformed RPC row, or network rejection', async () => {
    mockSupabase('Teacher');
    const token = await signToken(teacherId);

    const missingEnvRes = await app.request(
      `/api/v1/admin/exams/${examId}/publish`,
      { method: 'POST', headers: { Authorization: `Bearer ${token}` } },
      { SUPABASE_URL: project },
    );
    expect(missingEnvRes.status).toBe(503);
    expect(problemDetailsSchema.parse(await missingEnvRes.json()).code).toBe(
      'AUTHORIZATION_UNAVAILABLE',
    );

    publishRpcResponse = Response.json([{ exam_id: 'not-a-uuid' }]);
    const badRowRes = await post(
      `/api/v1/admin/exams/${examId}/publish`,
      token,
    );
    expect(badRowRes.status).toBe(503);
    expect(problemDetailsSchema.parse(await badRowRes.json()).code).toBe(
      'EXAMS_UNAVAILABLE',
    );

    vi.restoreAllMocks();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/auth/v1/.well-known/jwks.json')) {
        return Response.json(jwks);
      }
      if (url.endsWith('/rest/v1/rpc/has_current_role')) {
        const parsed = JSON.parse(String(init?.body ?? '{}')) as {
          role_name?: string;
        };
        return Response.json(parsed.role_name === 'Teacher');
      }
      throw new Error('network down');
    });
    const netRes = await post(`/api/v1/admin/exams/${examId}/publish`, token);
    expect(netRes.status).toBe(503);
    expect(problemDetailsSchema.parse(await netRes.json()).code).toBe(
      'EXAMS_UNAVAILABLE',
    );
  });
});
