import {
  importQuestionDraftsResponseSchema,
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

type Role = 'Student' | 'Teacher' | 'Admin';

const teacherId = '00000000-0000-4000-8000-000000000003';
const studentId = '00000000-0000-4000-8000-000000000001';
const jobId = '00000000-0000-4000-8000-000000002840';
const createdQuestionId = '00000000-0000-4000-8000-000000002849';

const validPayload = {
  idempotencyKey: 'idem-api-batch-1',
  fileName: 'mau.csv',
  sourceFormat: 'csv' as const,
  items: [
    {
      rowNumber: 2,
      externalCode: 'M-01',
      subjectCode: 'math' as const,
      topicLabel: 'Đại số',
      difficulty: 'easy' as const,
      content: 'Tính $1 + 1$.',
      options: ['$1$', '$2$', '$3$'],
      correctOptionIndex: 2,
      explanation: 'Vì $1 + 1 = 2$.',
      groupCode: null,
    },
  ],
};

describe('T028.4 bulk question draft import API', () => {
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
          kid: 'test-key-import',
          alg: 'ES256',
          use: 'sig',
        },
      ],
    };
  });

  beforeEach(() => {
    project = `https://imp-${crypto.randomUUID()}.supabase.co`;
    rpcResponse = Response.json([
      {
        job_id: jobId,
        replayed: false,
        total_rows: 1,
        created_count: 1,
        skipped_count: 0,
        created_question_ids: [createdQuestionId],
        skipped_row_numbers: [],
      },
    ]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function signToken(userId: string) {
    return new SignJWT({ sub: userId, role: 'authenticated' })
      .setProtectedHeader({ alg: 'ES256', kid: 'test-key-import' })
      .setIssuer(`${project}/auth/v1`)
      .setAudience('authenticated')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(key.privateKey);
  }

  function mockSupabase(role: Role, rpcCalled?: { count: number }) {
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
      if (url.endsWith('/rest/v1/rpc/has_current_role')) {
        const parsed = JSON.parse(String(init?.body ?? '{}')) as {
          role_name?: string;
        };
        return Response.json(parsed.role_name === role);
      }
      if (url.endsWith('/rest/v1/rpc/import_question_drafts')) {
        if (rpcCalled) rpcCalled.count += 1;
        return rpcResponse.clone();
      }
      return new Response('unexpected', { status: 500 });
    });
  }

  function postImport(body: unknown, token?: string) {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    return app.request(
      '/api/v1/admin/questions/import',
      { method: 'POST', headers, body: JSON.stringify(body) },
      {
        SUPABASE_URL: project,
        SUPABASE_PUBLISHABLE_KEY: 'publishable-test-key',
      },
    );
  }

  it('creates drafts on first import (201) and replays idempotent result (200) with no-store', async () => {
    mockSupabase('Teacher');
    const token = await signToken(teacherId);

    const createdRes = await postImport(validPayload, token);
    expect(createdRes.status).toBe(201);
    expect(createdRes.headers.get('Cache-Control')).toBe('no-store');
    const createdRaw = await createdRes.json();
    expect(importQuestionDraftsResponseSchema.parse(createdRaw)).toEqual({
      jobId,
      replayed: false,
      totalRows: 1,
      createdCount: 1,
      skippedCount: 0,
      createdQuestionIds: [createdQuestionId],
      skippedRowNumbers: [],
    });
    expect(createdRaw).not.toHaveProperty('correctOptionIndex');
    expect(createdRaw).not.toHaveProperty('scoringRuleVersion');

    rpcResponse = Response.json([
      {
        job_id: jobId,
        replayed: true,
        total_rows: 1,
        created_count: 1,
        skipped_count: 0,
        created_question_ids: [createdQuestionId],
        skipped_row_numbers: [],
      },
    ]);
    const replayRes = await postImport(validPayload, token);
    expect(replayRes.status).toBe(200);
    expect(replayRes.headers.get('Cache-Control')).toBe('no-store');
    expect(
      importQuestionDraftsResponseSchema.parse(await replayRes.json()).replayed,
    ).toBe(true);
  });

  it('returns 401 without token and blocks Student with 403 before calling RPC', async () => {
    const rpcCalled = { count: 0 };
    mockSupabase('Student', rpcCalled);

    expect((await postImport(validPayload)).status).toBe(401);

    const studentToken = await signToken(studentId);
    const forbidden = await postImport(validPayload, studentToken);
    expect(forbidden.status).toBe(403);
    expect(rpcCalled.count).toBe(0);
  });

  it('rejects empty items, out-of-range answer index, and oversized batches with 400', async () => {
    const rpcCalled = { count: 0 };
    mockSupabase('Teacher', rpcCalled);
    const token = await signToken(teacherId);

    const emptyRes = await postImport({ ...validPayload, items: [] }, token);
    expect(emptyRes.status).toBe(400);
    expect(problemDetailsSchema.parse(await emptyRes.json()).code).toBe(
      'INVALID_QUESTION_INPUT',
    );

    const badAnswerRes = await postImport(
      {
        ...validPayload,
        items: [{ ...validPayload.items[0]!, correctOptionIndex: 4 }],
      },
      token,
    );
    expect(badAnswerRes.status).toBe(400);

    const oversizedItems = Array.from({ length: 501 }, (_, idx) => ({
      ...validPayload.items[0]!,
      rowNumber: idx + 2,
      content: `Question ${idx + 1}`,
    }));
    const overRes = await postImport(
      { ...validPayload, items: oversizedItems },
      token,
    );
    expect(overRes.status).toBe(400);

    const int4OverflowRes = await postImport(
      {
        ...validPayload,
        items: [{ ...validPayload.items[0]!, rowNumber: 3_000_000_000 }],
      },
      token,
    );
    expect(int4OverflowRes.status).toBe(400);

    const unknownFieldRes = await postImport(
      { ...validPayload, unexpected: true },
      token,
    );
    expect(unknownFieldRes.status).toBe(400);
    expect(rpcCalled.count).toBe(0);
  });

  it('allows Admin role and hides raw database error details on 503', async () => {
    mockSupabase('Admin');
    const token = await signToken(teacherId);
    expect((await postImport(validPayload, token)).status).toBe(201);

    rpcResponse = Response.json(
      { code: '08006', message: 'secret connection failure detail' },
      { status: 500 },
    );
    const errRes = await postImport(validPayload, token);
    expect(errRes.status).toBe(503);
    const errBody = problemDetailsSchema.parse(await errRes.json());
    expect(errBody.title).not.toContain('secret connection failure');
  });

  it('maps RPC errors cleanly (42501 -> 403, 22023 -> 400, 08006 -> 503)', async () => {
    mockSupabase('Teacher');
    const token = await signToken(teacherId);

    rpcResponse = Response.json(
      { code: '42501', message: 'teacher or admin role required' },
      { status: 400 },
    );
    expect((await postImport(validPayload, token)).status).toBe(403);

    rpcResponse = Response.json(
      { code: '22023', message: 'invalid subjectCode' },
      { status: 400 },
    );
    expect((await postImport(validPayload, token)).status).toBe(400);

    rpcResponse = Response.json(
      { code: '08006', message: 'connection failure' },
      { status: 500 },
    );
    expect((await postImport(validPayload, token)).status).toBe(503);
  });

  it('documents /api/v1/admin/questions/import responses in OpenAPI without leaking answer fields', async () => {
    const res = await app.request('/api/v1/openapi.json');
    expect(res.status).toBe(200);
    const spec = (await res.json()) as {
      paths?: Record<
        string,
        { post?: { responses?: Record<string, unknown> } }
      >;
    };
    const op = spec.paths?.['/api/v1/admin/questions/import']?.post;
    expect(Object.keys(op?.responses ?? {}).sort()).toEqual([
      '200',
      '201',
      '400',
      '401',
      '403',
      '503',
    ]);
    expect(JSON.stringify(op?.responses)).not.toContain('correctOptionIndex');
    expect(JSON.stringify(op?.responses)).not.toContain('scoringRuleVersion');
  });
});
