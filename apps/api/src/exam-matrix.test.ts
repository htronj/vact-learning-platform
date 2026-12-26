import {
  createExamVersionResponseSchema,
  examDetailResponseSchema,
  listExamsResponseSchema,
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

const studentId = '00000000-0000-4000-8000-000000000001';
const ownerTeacherId = '00000000-0000-4000-8000-000000000003';
const otherTeacherId = '00000000-0000-4000-8000-000000031501';
const adminId = '00000000-0000-4000-8000-000000031502';

const examPubId = '00000000-0000-4000-8000-000000315401';
const examDraftId = '00000000-0000-4000-8000-000000315402';
const examArchivedId = '00000000-0000-4000-8000-000000315403';
const v1Id = '00000000-0000-4000-8000-000000315501';
const draftV1Id = '00000000-0000-4000-8000-000000315502';
const archivedV1Id = '00000000-0000-4000-8000-000000315503';
const v2Id = '00000000-0000-4000-8000-000000315504';
const sectionId = '00000000-0000-4000-8000-000000315601';
const subjectId = '00000000-0000-4000-8000-000000001001';
const eqId = '00000000-0000-4000-8000-000000315701';
const qId = '00000000-0000-4000-8000-000000315201';
const qvId = '00000000-0000-4000-8000-000000315301';
const opt1Id = '00000000-0000-4000-8000-000000315311';
const opt2Id = '00000000-0000-4000-8000-000000315312';

type RecordedCall = { path: string; auth: string | null; body: unknown };

describe('T031.5 exam draft permission and immutability HTTP matrix', () => {
  let key: Awaited<ReturnType<typeof generateKeyPair>>;
  let jwks: { keys: unknown[] };
  let project: string;
  let state: {
    v2DraftExists: boolean;
    v2Published: boolean;
  };
  let rpcCalls: RecordedCall[];
  let rolesByUser: Record<string, Role>;

  beforeAll(async () => {
    key = await generateKeyPair('ES256');
    jwks = {
      keys: [
        {
          ...(await exportJWK(key.publicKey)),
          kid: 'test-key-exam-matrix',
          alg: 'ES256',
          use: 'sig',
        },
      ],
    };
  });

  beforeEach(() => {
    project = `https://em-${crypto.randomUUID()}.supabase.co`;
    state = { v2DraftExists: false, v2Published: false };
    rpcCalls = [];
    rolesByUser = {
      [studentId]: 'Student',
      [ownerTeacherId]: 'Teacher',
      [otherTeacherId]: 'Teacher',
      [adminId]: 'Admin',
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function signToken(userId: string) {
    return new SignJWT({ sub: userId, role: 'authenticated' })
      .setProtectedHeader({ alg: 'ES256', kid: 'test-key-exam-matrix' })
      .setIssuer(`${project}/auth/v1`)
      .setAudience('authenticated')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(key.privateKey);
  }

  function decodeSub(authHeader: string | null): string | null {
    if (!authHeader?.startsWith('Bearer ')) return null;
    const parts = authHeader.slice(7).split('.');
    if (parts.length !== 3) return null;
    const b64 = parts[1]!.replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64.padEnd(Math.ceil(b64.length / 4) * 4, '=');
    const bytes = Uint8Array.from(atob(padded), (ch) => ch.charCodeAt(0));
    const payload = JSON.parse(new TextDecoder().decode(bytes)) as {
      sub?: string;
    };
    return payload.sub ?? null;
  }

  async function expectProblem(
    res: Response,
    expectedStatus: number,
    expectedCode?: string,
  ) {
    expect(res.status).toBe(expectedStatus);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('Content-Type')).toContain(
      'application/problem+json',
    );
    const body = problemDetailsSchema.parse(await res.json());
    expect(body.requestId).toBe(res.headers.get('X-Request-Id'));
    if (expectedCode) expect(body.code).toBe(expectedCode);
  }

  function buildDetail(
    examId: string,
    versionNo: number,
    versionId: string,
    status: 'draft' | 'published' | 'archived',
    versionStatus: 'draft' | 'published' | 'archived',
  ) {
    return {
      exam_id: examId,
      title:
        examId === examPubId
          ? 'Published Exam'
          : examId === examDraftId
            ? 'Draft Exam'
            : 'Archived Exam',
      description: null,
      exam_type: 'full_mock',
      status,
      created_by: ownerTeacherId,
      created_at: '2026-12-29T00:00:00.000Z',
      updated_at: '2026-12-29T00:00:00.000Z',
      version_id: versionId,
      version_no: versionNo,
      version_status: versionStatus,
      duration_minutes: versionNo === 2 ? 90 : 45,
      scoring_method: 'vact_standard',
      published_at:
        versionStatus === 'published' ? '2026-12-29T00:05:00.000Z' : null,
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
              content: 'Matrix Q1',
              difficulty: 'easy',
              estimated_seconds: 60,
              points: '10.00',
              sort_order: 1,
              group_version_id: null,
              group_title: null,
              group_content: null,
              options: [
                { id: opt1Id, content: 'A', sort_order: 1 },
                { id: opt2Id, content: 'B', sort_order: 2 },
              ],
            },
          ],
        },
      ],
    };
  }

  function installStatefulMock() {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      const headers = new Headers(init?.headers);
      const auth = headers.get('Authorization');
      const sub = decodeSub(auth);
      const role = sub ? rolesByUser[sub] : undefined;
      const body = init?.body
        ? (JSON.parse(String(init.body)) as Record<string, unknown>)
        : {};

      if (url.endsWith('/auth/v1/.well-known/jwks.json')) {
        return Response.json(jwks);
      }
      if (url.endsWith('/rest/v1/rpc/has_current_role')) {
        return Response.json(body.role_name === role);
      }
      if (url.includes('/rest/v1/rpc/')) {
        const path = new URL(url).pathname;
        rpcCalls.push({ path, auth, body });
      }
      if (url.endsWith('/rest/v1/rpc/list_exams')) {
        const isPrivileged = role === 'Admin' || sub === ownerTeacherId;
        const showV2 =
          state.v2Published || (isPrivileged && state.v2DraftExists);
        const rows = [
          {
            exam_id: examPubId,
            title: 'Published Exam',
            description: null,
            exam_type: 'full_mock',
            status: 'published',
            created_by: ownerTeacherId,
            created_at: '2026-12-29T00:00:00.000Z',
            updated_at: '2026-12-29T00:00:00.000Z',
            version_id: showV2 ? v2Id : v1Id,
            version_no: showV2 ? 2 : 1,
            version_status:
              showV2 && !state.v2Published ? 'draft' : 'published',
            duration_minutes: showV2 ? 90 : 45,
            scoring_method: 'vact_standard',
            published_at: '2026-12-29T00:05:00.000Z',
            section_count: 1,
            question_count: 1,
            total_points: '10.00',
            total_count: isPrivileged ? 3 : 1,
          },
        ];
        if (isPrivileged) {
          rows.push(
            {
              exam_id: examDraftId,
              title: 'Draft Exam',
              description: null,
              exam_type: 'full_mock',
              status: 'draft',
              created_by: ownerTeacherId,
              created_at: '2026-12-29T00:00:00.000Z',
              updated_at: '2026-12-29T00:00:00.000Z',
              version_id: draftV1Id,
              version_no: 1,
              version_status: 'draft',
              duration_minutes: 30,
              scoring_method: 'vact_standard',
              published_at: null as unknown as string,
              section_count: 1,
              question_count: 1,
              total_points: '10.00',
              total_count: 3,
            },
            {
              exam_id: examArchivedId,
              title: 'Archived Exam',
              description: null,
              exam_type: 'full_mock',
              status: 'archived',
              created_by: ownerTeacherId,
              created_at: '2026-12-29T00:00:00.000Z',
              updated_at: '2026-12-29T00:00:00.000Z',
              version_id: archivedV1Id,
              version_no: 1,
              version_status: 'archived',
              duration_minutes: 30,
              scoring_method: 'vact_standard',
              published_at: null as unknown as string,
              section_count: 0,
              question_count: 0,
              total_points: '0.00',
              total_count: 3,
            },
          );
        }
        return Response.json(rows);
      }
      if (url.endsWith('/rest/v1/rpc/get_exam_detail')) {
        const requestedExam = body.p_exam_id;
        const requestedVersion = body.p_version_id;
        const isPrivileged = role === 'Admin' || sub === ownerTeacherId;
        if (requestedExam === examDraftId || requestedExam === examArchivedId) {
          if (isPrivileged) {
            return requestedExam === examDraftId
              ? Response.json(
                  buildDetail(examDraftId, 1, draftV1Id, 'draft', 'draft'),
                )
              : Response.json(
                  buildDetail(
                    examArchivedId,
                    1,
                    archivedV1Id,
                    'archived',
                    'archived',
                  ),
                );
          }
          if (role === 'Teacher') {
            return Response.json(
              {
                code: '42501',
                message: 'cannot view another teacher draft exam',
              },
              { status: 400 },
            );
          }
          return Response.json(
            { code: 'P0002', message: 'exam not found' },
            { status: 400 },
          );
        }
        if (
          requestedVersion === v2Id &&
          state.v2DraftExists &&
          !state.v2Published &&
          !isPrivileged
        ) {
          if (role === 'Teacher') {
            return Response.json(
              {
                code: '42501',
                message: 'cannot view another teacher draft exam',
              },
              { status: 400 },
            );
          }
          return Response.json(
            { code: 'P0002', message: 'exam not found' },
            { status: 400 },
          );
        }
        if (requestedVersion === v1Id) {
          return Response.json(
            buildDetail(examPubId, 1, v1Id, 'published', 'published'),
          );
        }
        const useV2 =
          requestedVersion === v2Id ||
          state.v2Published ||
          (isPrivileged && state.v2DraftExists);
        return Response.json(
          buildDetail(
            examPubId,
            useV2 ? 2 : 1,
            useV2 ? v2Id : v1Id,
            'published',
            useV2 && !state.v2Published ? 'draft' : 'published',
          ),
        );
      }
      if (url.endsWith('/rest/v1/rpc/publish_exam')) {
        const isPrivileged = role === 'Admin' || sub === ownerTeacherId;
        if (!isPrivileged) {
          return Response.json(
            { code: '42501', message: 'cannot publish another teacher exam' },
            { status: 400 },
          );
        }
        if (body.p_exam_id === examPubId && !state.v2DraftExists) {
          return Response.json(
            { code: '55000', message: 'no draft exam version to publish' },
            { status: 400 },
          );
        }
        state.v2DraftExists = false;
        state.v2Published = true;
        return Response.json([
          {
            exam_id: examPubId,
            exam_version_id: v2Id,
            version_no: 2,
            version_status: 'published',
            exam_status: 'published',
            published_at: '2026-12-29T00:10:00.000Z',
            section_count: 1,
            question_count: 1,
            total_points: '10.00',
          },
        ]);
      }
      if (url.endsWith('/rest/v1/rpc/create_exam_version')) {
        const isPrivileged = role === 'Admin' || sub === ownerTeacherId;
        if (!isPrivileged) {
          return Response.json(
            { code: '42501', message: 'cannot version another teacher exam' },
            { status: 400 },
          );
        }
        if (state.v2DraftExists) {
          return Response.json(
            {
              code: '55000',
              message: 'exam already has an active draft version',
            },
            { status: 400 },
          );
        }
        state.v2DraftExists = true;
        return Response.json([
          {
            exam_id: examPubId,
            exam_version_id: v2Id,
            version_no: 2,
            version_status: 'draft',
            source_version_id: v1Id,
          },
        ]);
      }
      return new Response('unexpected', { status: 500 });
    });
  }

  function req(method: 'GET' | 'POST', path: string, token?: string) {
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    return app.request(
      path,
      { method, headers },
      {
        SUPABASE_URL: project,
        SUPABASE_PUBLISHABLE_KEY: 'publishable-test-key',
      },
    );
  }

  it('blocks unauthenticated callers on all exam endpoints with 401 problem+json', async () => {
    installStatefulMock();
    for (const [method, path] of [
      ['GET', '/api/v1/exams'],
      ['GET', `/api/v1/exams/${examPubId}`],
      ['POST', `/api/v1/admin/exams/${examPubId}/publish`],
      ['POST', `/api/v1/admin/exams/${examPubId}/versions`],
    ] as const) {
      await expectProblem(await req(method, path), 401);
    }
    expect(rpcCalls).toEqual([]);
  });

  it('enforces draft/archived visibility and blocks Student before authoring RPCs', async () => {
    installStatefulMock();
    const studentToken = await signToken(studentId);
    const ownerToken = await signToken(ownerTeacherId);
    const otherToken = await signToken(otherTeacherId);
    const adminToken = await signToken(adminId);

    // Draft & archived visibility matrix.
    for (const hiddenId of [examDraftId, examArchivedId]) {
      await expectProblem(
        await req('GET', `/api/v1/exams/${hiddenId}`, studentToken),
        404,
        'EXAM_NOT_FOUND',
      );
      await expectProblem(
        await req('GET', `/api/v1/exams/${hiddenId}`, otherToken),
        403,
        'EXAM_FORBIDDEN',
      );
      const ownerDetail = examDetailResponseSchema.parse(
        await (
          await req('GET', `/api/v1/exams/${hiddenId}`, ownerToken)
        ).json(),
      );
      expect(ownerDetail.examId).toBe(hiddenId);
      const adminDetail = examDetailResponseSchema.parse(
        await (
          await req('GET', `/api/v1/exams/${hiddenId}`, adminToken)
        ).json(),
      );
      expect(adminDetail.examId).toBe(hiddenId);
    }

    // List matrix.
    for (const token of [studentToken, otherToken]) {
      const list = listExamsResponseSchema.parse(
        await (await req('GET', '/api/v1/exams', token)).json(),
      );
      expect(list.items.map((i) => i.examId)).toEqual([examPubId]);
    }
    for (const token of [ownerToken, adminToken]) {
      const list = listExamsResponseSchema.parse(
        await (await req('GET', '/api/v1/exams', token)).json(),
      );
      expect(list.items.map((i) => i.examId)).toEqual([
        examPubId,
        examDraftId,
        examArchivedId,
      ]);
    }

    // Student blocked by requireRole BEFORE calling authoring RPCs.
    rpcCalls.length = 0;
    await expectProblem(
      await req(
        'POST',
        `/api/v1/admin/exams/${examPubId}/publish`,
        studentToken,
      ),
      403,
      'FORBIDDEN',
    );
    await expectProblem(
      await req(
        'POST',
        `/api/v1/admin/exams/${examPubId}/versions`,
        studentToken,
      ),
      403,
      'FORBIDDEN',
    );
    expect(rpcCalls).toEqual([]);

    // Other Teacher blocked by RPC (403 EXAM_FORBIDDEN).
    await expectProblem(
      await req('POST', `/api/v1/admin/exams/${examPubId}/publish`, otherToken),
      403,
      'EXAM_FORBIDDEN',
    );
    await expectProblem(
      await req(
        'POST',
        `/api/v1/admin/exams/${examPubId}/versions`,
        otherToken,
      ),
      403,
      'EXAM_FORBIDDEN',
    );
  });

  it('clones draft v2, isolates it per role, publishes v2, and preserves v1 intact', async () => {
    installStatefulMock();
    const studentToken = await signToken(studentId);
    const ownerToken = await signToken(ownerTeacherId);
    const otherToken = await signToken(otherTeacherId);
    const adminToken = await signToken(adminId);

    // Repeat publish without draft -> 409 EXAM_NO_DRAFT_VERSION.
    await expectProblem(
      await req('POST', `/api/v1/admin/exams/${examPubId}/publish`, ownerToken),
      409,
      'EXAM_NO_DRAFT_VERSION',
    );

    // Clone draft v2 (201); second clone rejected (409 EXAM_ACTIVE_DRAFT_EXISTS).
    const cloneRes = await req(
      'POST',
      `/api/v1/admin/exams/${examPubId}/versions`,
      ownerToken,
    );
    expect(cloneRes.status).toBe(201);
    expect(cloneRes.headers.get('Cache-Control')).toBe('no-store');
    expect(
      createExamVersionResponseSchema.parse(await cloneRes.json()).versionNo,
    ).toBe(2);
    await expectProblem(
      await req(
        'POST',
        `/api/v1/admin/exams/${examPubId}/versions`,
        ownerToken,
      ),
      409,
      'EXAM_ACTIVE_DRAFT_EXISTS',
    );

    // Draft v2 open: Student & other Teacher see v1 (45m) and cannot fetch draft v2.
    rpcCalls.length = 0;
    await expectProblem(
      await req(
        'GET',
        `/api/v1/exams/${examPubId}?versionId=${v2Id}`,
        studentToken,
      ),
      404,
      'EXAM_NOT_FOUND',
    );
    expect(rpcCalls.at(-1)).toEqual({
      path: '/rest/v1/rpc/get_exam_detail',
      auth: `Bearer ${studentToken}`,
      body: { p_exam_id: examPubId, p_version_id: v2Id },
    });
    await expectProblem(
      await req(
        'GET',
        `/api/v1/exams/${examPubId}?versionId=${v2Id}`,
        otherToken,
      ),
      403,
      'EXAM_FORBIDDEN',
    );

    const studentListDuringDraft = listExamsResponseSchema.parse(
      await (await req('GET', '/api/v1/exams', studentToken)).json(),
    );
    expect(studentListDuringDraft.items[0]?.versionNo).toBe(1);
    expect(studentListDuringDraft.items[0]?.durationMinutes).toBe(45);

    const ownerDraftV2 = examDetailResponseSchema.parse(
      await (
        await req(
          'GET',
          `/api/v1/exams/${examPubId}?versionId=${v2Id}`,
          ownerToken,
        )
      ).json(),
    );
    expect(ownerDraftV2.versionNo).toBe(2);
    expect(ownerDraftV2.versionStatus).toBe('draft');
    expect(ownerDraftV2.durationMinutes).toBe(90);

    const adminDraftV2 = examDetailResponseSchema.parse(
      await (
        await req(
          'GET',
          `/api/v1/exams/${examPubId}?versionId=${v2Id}`,
          adminToken,
        )
      ).json(),
    );
    expect(adminDraftV2.versionNo).toBe(2);
    expect(adminDraftV2.versionStatus).toBe('draft');

    // Admin publishes draft v2 (200).
    const pubV2Res = await req(
      'POST',
      `/api/v1/admin/exams/${examPubId}/publish`,
      adminToken,
    );
    expect(pubV2Res.status).toBe(200);
    expect(pubV2Res.headers.get('Cache-Control')).toBe('no-store');
    expect(
      publishExamResponseSchema.parse(await pubV2Res.json()).versionNo,
    ).toBe(2);

    // Student sees new v2 (90m) by default AND can still inspect immutable v1 (45m).
    const studentV2 = examDetailResponseSchema.parse(
      await (
        await req('GET', `/api/v1/exams/${examPubId}`, studentToken)
      ).json(),
    );
    expect(studentV2.versionNo).toBe(2);
    expect(studentV2.durationMinutes).toBe(90);

    rpcCalls.length = 0;
    const studentV1 = examDetailResponseSchema.parse(
      await (
        await req(
          'GET',
          `/api/v1/exams/${examPubId}?versionId=${v1Id}`,
          studentToken,
        )
      ).json(),
    );
    expect(studentV1.versionNo).toBe(1);
    expect(studentV1.durationMinutes).toBe(45);
    expect(rpcCalls.at(-1)).toEqual({
      path: '/rest/v1/rpc/get_exam_detail',
      auth: `Bearer ${studentToken}`,
      body: { p_exam_id: examPubId, p_version_id: v1Id },
    });
  });
});
