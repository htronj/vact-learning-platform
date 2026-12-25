import {
  authoringQuestionsResponseSchema,
  createQuestionVersionResponseSchema,
  problemDetailsSchema,
  questionVersionsResponseSchema,
  saveQuestionDraftResponseSchema,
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

const subjectId = '00000000-0000-4000-8000-000000001700';
const questionId = '00000000-0000-4000-8000-000000002301';
const versionId = '00000000-0000-4000-8000-000000002311';
const teacherId = '00000000-0000-4000-8000-000000000003';
const studentId = '00000000-0000-4000-8000-000000000001';
const stamp = '2026-12-24T06:00:00+00:00';

const validPayload = {
  subjectId,
  content: 'Tính $2 + 2$.',
  options: ['$2$', '$3$', '$4$', '$5$'],
  correctOptionIndex: 3,
  difficulty: 'easy' as const,
  explanation: 'Ta có $2 + 2 = 4$.',
  hint: 'Cộng trực tiếp.',
  estimatedSeconds: 45,
};

describe('T023.3 question draft authoring API', () => {
  let key: Awaited<ReturnType<typeof generateKeyPair>>;
  let jwks: { keys: unknown[] };
  let project: string;
  let rpcBehavior: (
    fn: string,
    body: Record<string, unknown>,
  ) => Response;

  beforeAll(async () => {
    key = await generateKeyPair('ES256');
    jwks = {
      keys: [
        {
          ...(await exportJWK(key.publicKey)),
          kid: 'test-key-q',
          alg: 'ES256',
          use: 'sig',
        },
      ],
    };
  });

  beforeEach(() => {
    project = `https://q-${crypto.randomUUID()}.supabase.co`;
    rpcBehavior = (fn) => {
      if (fn === 'save_question_draft') {
        return Response.json([
          {
            question_id: questionId,
            question_version_id: versionId,
            version_no: 1,
            status: 'draft',
          },
        ]);
      }
      if (fn === 'list_authoring_questions') {
        return Response.json([
          {
            question_id: questionId,
            question_version_id: versionId,
            version_no: 1,
            subject_id: subjectId,
            content: validPayload.content,
            difficulty: 'easy',
            explanation: validPayload.explanation,
            hint: validPayload.hint,
            estimated_seconds: 45,
            status: 'draft',
            created_by: teacherId,
            created_at: stamp,
            updated_at: stamp,
            options: validPayload.options.map((content, idx) => ({
              id: `00000000-0000-4000-8000-00000000232${idx + 1}`,
              content,
              sortOrder: idx + 1,
            })),
            correct_option_index: 3,
          },
        ]);
      }
      if (fn === 'create_question_version') {
        return Response.json([
          {
            question_id: questionId,
            question_version_id: '00000000-0000-4000-8000-000000002312',
            version_no: 2,
            version_status: 'draft',
          },
        ]);
      }
      if (fn === 'list_question_versions') {
        return Response.json([
          {
            question_version_id: '00000000-0000-4000-8000-000000002312',
            version_no: 2,
            version_status: 'draft',
            subject_id: subjectId,
            content: 'V2 content',
            difficulty: 'medium',
            explanation: null,
            hint: null,
            estimated_seconds: 60,
            created_at: stamp,
            options: validPayload.options.map((content, idx) => ({
              id: `00000000-0000-4000-8000-00000000233${idx + 1}`,
              content,
              sortOrder: idx + 1,
            })),
            correct_option_index: 2,
          },
          {
            question_version_id: versionId,
            version_no: 1,
            version_status: 'published',
            subject_id: subjectId,
            content: validPayload.content,
            difficulty: 'easy',
            explanation: validPayload.explanation,
            hint: validPayload.hint,
            estimated_seconds: 45,
            created_at: stamp,
            options: validPayload.options.map((content, idx) => ({
              id: `00000000-0000-4000-8000-00000000232${idx + 1}`,
              content,
              sortOrder: idx + 1,
            })),
            correct_option_index: 3,
          },
        ]);
      }
      return Response.json({ code: 'PGRST202', message: 'not found' }, { status: 404 });
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function tokenFor(userId: string) {
    return new SignJWT({ sub: userId, role: 'authenticated' })
      .setProtectedHeader({ alg: 'ES256', kid: 'test-key-q' })
      .setIssuer(`${project}/auth/v1`)
      .setAudience('authenticated')
      .setIssuedAt()
      .setExpirationTime('10m')
      .sign(key.privateKey);
  }

  function mockSupabase(role: Role, calls?: Array<{ fn: string; body: Record<string, unknown> }>) {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith('/auth/v1/.well-known/jwks.json')) {
        return Response.json(jwks);
      }
      if (url.includes('/rest/v1/rpc/has_current_role')) {
        const parsed = JSON.parse(String(init?.body ?? '{}')) as { role_name?: string };
        return Response.json(parsed.role_name === role);
      }
      const rpcMatch = url.match(/\/rest\/v1\/rpc\/([a-z_]+)/);
      if (rpcMatch) {
        const fn = rpcMatch[1]!;
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        calls?.push({ fn, body });
        return rpcBehavior(fn, body);
      }
      return Response.json({ message: 'unexpected' }, { status: 500 });
    });
  }

  function env() {
    return {
      SUPABASE_URL: project,
      SUPABASE_PUBLISHABLE_KEY: 'publishable-test-key',
    };
  }

  it('creates and lists question drafts for a Teacher with no-store caching', async () => {
    const calls: Array<{ fn: string; body: Record<string, unknown> }> = [];
    mockSupabase('Teacher', calls);
    const token = await tokenFor(teacherId);

    const createRes = await app.request(
      '/api/v1/admin/questions',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(validPayload),
      },
      env(),
    );
    expect(createRes.status).toBe(201);
    expect(createRes.headers.get('cache-control')).toBe('no-store');
    expect(saveQuestionDraftResponseSchema.parse(await createRes.json())).toEqual({
      questionId,
      questionVersionId: versionId,
      versionNo: 1,
      status: 'draft',
    });
    expect(calls[0]).toEqual({
      fn: 'save_question_draft',
      body: {
        p_subject_id: subjectId,
        p_content: validPayload.content,
        p_options: validPayload.options,
        p_correct_option_index: 3,
        p_difficulty: 'easy',
        p_explanation: validPayload.explanation,
        p_hint: validPayload.hint,
        p_estimated_seconds: 45,
      },
    });

    const listRes = await app.request(
      '/api/v1/admin/questions',
      { headers: { Authorization: `Bearer ${token}` } },
      env(),
    );
    expect(listRes.status).toBe(200);
    expect(listRes.headers.get('cache-control')).toBe('no-store');
    const listBody = authoringQuestionsResponseSchema.parse(await listRes.json());
    expect(listBody.items).toHaveLength(1);
    expect(listBody.items[0]?.correctOptionIndex).toBe(3);
  });

  it('rejects invalid payloads and out-of-range correctOptionIndex with 400 Problem Details', async () => {
    mockSupabase('Teacher');
    const token = await tokenFor(teacherId);

    const res = await app.request(
      '/api/v1/admin/questions',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ...validPayload, correctOptionIndex: 5 }),
      },
      env(),
    );
    expect(res.status).toBe(400);
    expect(res.headers.get('content-type')).toContain('application/problem+json');
    expect(problemDetailsSchema.parse(await res.json()).code).toBe(
      'INVALID_QUESTION_INPUT',
    );
  });

  it('maps RPC errors on PUT cleanly (409 not draft, 404 missing, 403 forbidden)', async () => {
    mockSupabase('Teacher');
    const token = await tokenFor(teacherId);

    rpcBehavior = () =>
      Response.json(
        { code: '55000', message: 'only draft questions can be edited directly' },
        { status: 400 },
      );
    const conflictRes = await app.request(
      `/api/v1/admin/questions/${questionId}`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(validPayload),
      },
      env(),
    );
    expect(conflictRes.status).toBe(409);
    expect(problemDetailsSchema.parse(await conflictRes.json()).code).toBe(
      'QUESTION_NOT_DRAFT',
    );

    rpcBehavior = () =>
      Response.json({ code: 'P0002', message: 'question not found' }, { status: 404 });
    const missingRes = await app.request(
      `/api/v1/admin/questions/${questionId}`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(validPayload),
      },
      env(),
    );
    expect(missingRes.status).toBe(404);
    expect(problemDetailsSchema.parse(await missingRes.json()).code).toBe(
      'QUESTION_NOT_FOUND',
    );
  });

  it('forbids Student from reading or saving authoring questions', async () => {
    mockSupabase('Student');
    const token = await tokenFor(studentId);

    const getRes = await app.request(
      '/api/v1/admin/questions',
      { headers: { Authorization: `Bearer ${token}` } },
      env(),
    );
    expect(getRes.status).toBe(403);

    const postRes = await app.request(
      '/api/v1/admin/questions',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(validPayload),
      },
      env(),
    );
    expect(postRes.status).toBe(403);
  });

  it('returns 401 without token, 400 on malformed JSON, 403 on cross-teacher RPC denial, and 409 on missing subject', async () => {
    mockSupabase('Teacher');
    const token = await tokenFor(teacherId);

    const noAuth = await app.request('/api/v1/admin/questions', {}, env());
    expect(noAuth.status).toBe(401);

    const malformed = await app.request(
      '/api/v1/admin/questions',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: '{invalid-json',
      },
      env(),
    );
    expect(malformed.status).toBe(400);
    expect(malformed.headers.get('cache-control')).toBe('no-store');
    expect(problemDetailsSchema.parse(await malformed.json()).code).toBe(
      'INVALID_QUESTION_INPUT',
    );

    rpcBehavior = () =>
      Response.json(
        { code: '42501', message: 'cannot edit another teacher question' },
        { status: 403 },
      );
    const forbidden = await app.request(
      `/api/v1/admin/questions/${questionId}`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(validPayload),
      },
      env(),
    );
    expect(forbidden.status).toBe(403);

    rpcBehavior = () =>
      Response.json(
        { code: '23503', message: 'foreign key violation' },
        { status: 409 },
      );
    const badSubject = await app.request(
      '/api/v1/admin/questions',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(validPayload),
      },
      env(),
    );
    expect(badSubject.status).toBe(409);
    expect(problemDetailsSchema.parse(await badSubject.json()).code).toBe(
      'QUESTION_SUBJECT_CONFLICT',
    );
  });

  it('creates and lists question versions for Teacher and maps version conflicts to 409', async () => {
    const calls: Array<{ fn: string; body: Record<string, unknown> }> = [];
    mockSupabase('Teacher', calls);
    const token = await tokenFor(teacherId);

    const createRes = await app.request(
      `/api/v1/admin/questions/${questionId}/versions`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      },
      env(),
    );
    expect(createRes.status).toBe(201);
    expect(createRes.headers.get('cache-control')).toBe('no-store');
    expect(createQuestionVersionResponseSchema.parse(await createRes.json())).toEqual({
      questionId,
      questionVersionId: '00000000-0000-4000-8000-000000002312',
      versionNo: 2,
      versionStatus: 'draft',
    });
    expect(calls[0]).toEqual({
      fn: 'create_question_version',
      body: { p_question_id: questionId },
    });

    const listRes = await app.request(
      `/api/v1/admin/questions/${questionId}/versions`,
      { headers: { Authorization: `Bearer ${token}` } },
      env(),
    );
    expect(listRes.status).toBe(200);
    expect(listRes.headers.get('cache-control')).toBe('no-store');
    const versions = questionVersionsResponseSchema.parse(await listRes.json());
    expect(versions.items).toHaveLength(2);
    expect(versions.items[0]?.versionNo).toBe(2);
    expect(versions.items[0]?.versionStatus).toBe('draft');
    expect(versions.items[1]?.versionNo).toBe(1);
    expect(versions.items[1]?.versionStatus).toBe('published');

    rpcBehavior = () =>
      Response.json(
        { code: '55000', message: 'a draft version already exists for this question' },
        { status: 400 },
      );
    const conflictRes = await app.request(
      `/api/v1/admin/questions/${questionId}/versions`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      },
      env(),
    );
    expect(conflictRes.status).toBe(409);
    expect(problemDetailsSchema.parse(await conflictRes.json()).code).toBe(
      'QUESTION_VERSION_CONFLICT',
    );
  });
});
