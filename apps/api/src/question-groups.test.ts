import {
  createQuestionGroupVersionResponseSchema,
  problemDetailsSchema,
  questionGroupsResponseSchema,
  questionGroupVersionsResponseSchema,
  saveQuestionGroupDraftResponseSchema,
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

const groupId = '00000000-0000-4000-8000-000000002501';
const gv1Id = '00000000-0000-4000-8000-000000002511';
const gv2Id = '00000000-0000-4000-8000-000000002512';
const teacherId = '00000000-0000-4000-8000-000000000003';
const studentId = '00000000-0000-4000-8000-000000000001';
const stamp = '2026-12-26T06:00:00+00:00';

describe('T025.2 question group authoring & versioning API', () => {
  let key: Awaited<ReturnType<typeof generateKeyPair>>;
  let jwks: { keys: unknown[] };
  let project: string;
  let rpcBehavior: (fn: string, body: Record<string, unknown>) => Response;

  beforeAll(async () => {
    key = await generateKeyPair('ES256');
    jwks = {
      keys: [
        {
          ...(await exportJWK(key.publicKey)),
          kid: 'test-key-qg',
          alg: 'ES256',
          use: 'sig',
        },
      ],
    };
  });

  beforeEach(() => {
    project = `https://qg-${crypto.randomUUID()}.supabase.co`;
    rpcBehavior = (fn) => {
      if (fn === 'save_question_group_draft') {
        return Response.json([
          {
            group_id: groupId,
            group_version_id: gv1Id,
            version_no: 1,
            version_status: 'draft',
            status: 'draft',
          },
        ]);
      }
      if (fn === 'list_question_groups') {
        return Response.json([
          {
            group_id: groupId,
            group_version_id: gv1Id,
            version_no: 1,
            version_status: 'published',
            title: 'Bảng số liệu V1',
            content: 'Stimulus V1',
            status: 'published',
            created_by: teacherId,
            created_at: stamp,
            updated_at: stamp,
            question_count: 2,
          },
        ]);
      }
      if (fn === 'create_question_group_version') {
        return Response.json([
          {
            group_id: groupId,
            group_version_id: gv2Id,
            version_no: 2,
            version_status: 'draft',
          },
        ]);
      }
      if (fn === 'list_question_group_versions') {
        return Response.json([
          {
            group_version_id: gv2Id,
            version_no: 2,
            version_status: 'draft',
            title: 'Bảng số liệu V2',
            content: 'Stimulus V2',
            created_at: stamp,
            question_count: 0,
          },
          {
            group_version_id: gv1Id,
            version_no: 1,
            version_status: 'published',
            title: 'Bảng số liệu V1',
            content: 'Stimulus V1',
            created_at: stamp,
            question_count: 2,
          },
        ]);
      }
      return Response.json({ code: 'PGRST202' }, { status: 404 });
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function tokenFor(userId: string) {
    return new SignJWT({ sub: userId, role: 'authenticated' })
      .setProtectedHeader({ alg: 'ES256', kid: 'test-key-qg' })
      .setIssuer(`${project}/auth/v1`)
      .setAudience('authenticated')
      .setIssuedAt()
      .setExpirationTime('10m')
      .sign(key.privateKey);
  }

  function mockSupabase(
    role: Role,
    calls?: Array<{ fn: string; body: Record<string, unknown> }>,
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
      if (url.includes('/rest/v1/rpc/has_current_role')) {
        const parsed = JSON.parse(String(init?.body ?? '{}')) as {
          role_name?: string;
        };
        return Response.json(parsed.role_name === role);
      }
      const rpcMatch = url.match(/\/rest\/v1\/rpc\/([a-z_]+)/);
      if (rpcMatch) {
        const fn = rpcMatch[1]!;
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<
          string,
          unknown
        >;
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

  it('creates, lists, versions, and lists versions of a question group for Teacher', async () => {
    const calls: Array<{ fn: string; body: Record<string, unknown> }> = [];
    mockSupabase('Teacher', calls);
    const token = await tokenFor(teacherId);

    const createRes = await app.request(
      '/api/v1/admin/question-groups',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: 'Bảng số liệu V1',
          content: 'Stimulus V1',
        }),
      },
      env(),
    );
    expect(createRes.status).toBe(201);
    expect(createRes.headers.get('cache-control')).toBe('no-store');
    expect(
      saveQuestionGroupDraftResponseSchema.parse(await createRes.json()),
    ).toEqual({
      groupId,
      groupVersionId: gv1Id,
      versionNo: 1,
      versionStatus: 'draft',
      status: 'draft',
    });
    expect(calls[0]).toEqual({
      fn: 'save_question_group_draft',
      body: { p_content: 'Stimulus V1', p_title: 'Bảng số liệu V1' },
    });

    const listRes = await app.request(
      '/api/v1/admin/question-groups',
      { headers: { Authorization: `Bearer ${token}` } },
      env(),
    );
    expect(listRes.status).toBe(200);
    expect(listRes.headers.get('cache-control')).toBe('no-store');
    const groups = questionGroupsResponseSchema.parse(await listRes.json());
    expect(groups.items[0]?.questionCount).toBe(2);

    const versionRes = await app.request(
      `/api/v1/admin/question-groups/${groupId}/versions`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      },
      env(),
    );
    expect(versionRes.status).toBe(201);
    expect(
      createQuestionGroupVersionResponseSchema.parse(await versionRes.json()),
    ).toEqual({
      groupId,
      groupVersionId: gv2Id,
      versionNo: 2,
      versionStatus: 'draft',
    });

    const historyRes = await app.request(
      `/api/v1/admin/question-groups/${groupId}/versions`,
      { headers: { Authorization: `Bearer ${token}` } },
      env(),
    );
    expect(historyRes.status).toBe(200);
    const history = questionGroupVersionsResponseSchema.parse(
      await historyRes.json(),
    );
    expect(history.items).toHaveLength(2);
    expect(history.items[0]?.versionNo).toBe(2);
    expect(history.items[1]?.questionCount).toBe(2);

    const updateRes = await app.request(
      `/api/v1/admin/question-groups/${groupId}`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: 'Bảng số liệu V1 cập nhật',
          content: 'Stimulus V1 updated',
        }),
      },
      env(),
    );
    expect(updateRes.status).toBe(200);
    expect(
      saveQuestionGroupDraftResponseSchema.parse(await updateRes.json()),
    ).toMatchObject({ groupId, versionNo: 1, versionStatus: 'draft' });
  });

  it('rejects invalid input (400), forbids Student (403), requires auth (401), and maps 404/409 conflicts', async () => {
    mockSupabase('Teacher');
    const token = await tokenFor(teacherId);

    const noAuth = await app.request('/api/v1/admin/question-groups', {}, env());
    expect(noAuth.status).toBe(401);

    const blank = await app.request(
      '/api/v1/admin/question-groups',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ title: 'Empty', content: '   ' }),
      },
      env(),
    );
    expect(blank.status).toBe(400);
    expect(problemDetailsSchema.parse(await blank.json()).code).toBe(
      'INVALID_QUESTION_GROUP_INPUT',
    );

    rpcBehavior = () =>
      Response.json(
        {
          code: '55000',
          message: 'only draft question groups can be edited directly',
        },
        { status: 400 },
      );
    const notDraft = await app.request(
      `/api/v1/admin/question-groups/${groupId}`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ content: 'Edited' }),
      },
      env(),
    );
    expect(notDraft.status).toBe(409);
    expect(problemDetailsSchema.parse(await notDraft.json()).code).toBe(
      'QUESTION_GROUP_NOT_DRAFT',
    );

    const versionConflict = await app.request(
      `/api/v1/admin/question-groups/${groupId}/versions`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      },
      env(),
    );
    expect(versionConflict.status).toBe(409);
    expect(problemDetailsSchema.parse(await versionConflict.json()).code).toBe(
      'QUESTION_GROUP_VERSION_CONFLICT',
    );

    rpcBehavior = () =>
      Response.json(
        { code: 'P0002', message: 'question group not found' },
        { status: 404 },
      );
    const missingVersions = await app.request(
      `/api/v1/admin/question-groups/${groupId}/versions`,
      { headers: { Authorization: `Bearer ${token}` } },
      env(),
    );
    expect(missingVersions.status).toBe(404);
    expect(problemDetailsSchema.parse(await missingVersions.json()).code).toBe(
      'QUESTION_GROUP_NOT_FOUND',
    );

    vi.restoreAllMocks();
    mockSupabase('Student');
    const studentToken = await tokenFor(studentId);
    const studentRes = await app.request(
      '/api/v1/admin/question-groups',
      { headers: { Authorization: `Bearer ${studentToken}` } },
      env(),
    );
    expect(studentRes.status).toBe(403);
  });

  it('documents question group endpoints in OpenAPI', async () => {
    const res = await app.request('/api/v1/openapi.json');
    expect(res.status).toBe(200);
    const spec = (await res.json()) as { paths: Record<string, unknown> };
    expect(spec.paths).toHaveProperty('/api/v1/admin/question-groups');
    expect(spec.paths).toHaveProperty('/api/v1/admin/question-groups/{id}');
    expect(spec.paths).toHaveProperty(
      '/api/v1/admin/question-groups/{id}/versions',
    );
  });
});
