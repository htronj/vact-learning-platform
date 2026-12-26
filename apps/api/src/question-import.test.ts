import {
  importQuestionDraftsResponseSchema,
  normalizeQuestionContentForHash,
  problemDetailsSchema,
  QUESTION_IMPORT_SAMPLE_ROWS,
  validateQuestionImportRows,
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

describe('T028.8 bulk import matrix (API)', () => {
  let key: Awaited<ReturnType<typeof generateKeyPair>>;
  let jwks: { keys: unknown[] };
  let project: string;

  beforeAll(async () => {
    key = await generateKeyPair('ES256');
    jwks = {
      keys: [
        {
          ...(await exportJWK(key.publicKey)),
          kid: 'test-key-matrix',
          alg: 'ES256',
          use: 'sig',
        },
      ],
    };
  });

  beforeEach(() => {
    project = `https://mtx-${crypto.randomUUID()}.supabase.co`;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function signTeacherToken() {
    return new SignJWT({ sub: teacherId, role: 'authenticated' })
      .setProtectedHeader({ alg: 'ES256', kid: 'test-key-matrix' })
      .setIssuer(`${project}/auth/v1`)
      .setAudience('authenticated')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(key.privateKey);
  }

  function installStatefulImportRpcMock() {
    const jobsByKey = new Map<
      string,
      {
        job_id: string;
        total_rows: number;
        created_count: number;
        skipped_count: number;
        created_question_ids: string[];
        skipped_row_numbers: number[];
      }
    >();
    const seenFingerprints = new Set<string>();
    const rpcCalls: Array<{
      p_idempotency_key: string;
      p_file_name: string;
      p_source_format: string;
      p_items: Array<{
        rowNumber: number;
        subjectCode: string;
        content: string;
      }>;
    }> = [];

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
        return Response.json(parsed.role_name === 'Teacher');
      }
      if (url.endsWith('/rest/v1/rpc/import_question_drafts')) {
        const rpcBody = JSON.parse(String(init?.body ?? '{}')) as {
          p_idempotency_key: string;
          p_file_name: string;
          p_source_format: string;
          p_items: Array<{
            rowNumber: number;
            subjectCode: string;
            content: string;
          }>;
        };
        rpcCalls.push(rpcBody);
        const existingJob = jobsByKey.get(rpcBody.p_idempotency_key);
        if (existingJob) {
          return Response.json([{ ...existingJob, replayed: true }]);
        }
        const createdIds: string[] = [];
        const skippedRows: number[] = [];
        for (const item of rpcBody.p_items) {
          const keyStr = `${item.subjectCode}\n${normalizeQuestionContentForHash(item.content)}`;
          if (seenFingerprints.has(keyStr)) {
            skippedRows.push(item.rowNumber);
          } else {
            seenFingerprints.add(keyStr);
            createdIds.push(crypto.randomUUID());
          }
        }
        const job = {
          job_id: crypto.randomUUID(),
          total_rows: rpcBody.p_items.length,
          created_count: createdIds.length,
          skipped_count: skippedRows.length,
          created_question_ids: createdIds,
          skipped_row_numbers: skippedRows,
        };
        jobsByKey.set(rpcBody.p_idempotency_key, job);
        return Response.json([{ ...job, replayed: false }]);
      }
      return new Response('unexpected', { status: 500 });
    });

    return { seenFingerprints, rpcCalls };
  }

  function postImport(body: unknown, token: string) {
    return app.request(
      '/api/v1/admin/questions/import',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      },
      {
        SUPABASE_URL: project,
        SUPABASE_PUBLISHABLE_KEY: 'publishable-test-key',
      },
    );
  }

  const sampleItems = validateQuestionImportRows(
    QUESTION_IMPORT_SAMPLE_ROWS.map((cells, idx) => ({
      rowNumber: idx + 2,
      cells,
    })),
  ).map((row) => ({
    rowNumber: row.rowNumber,
    ...row.draft!,
  }));

  it('imports valid batches across csv, xlsx, and docx formats (201, skippedCount: 0)', async () => {
    const { rpcCalls } = installStatefulImportRpcMock();
    const token = await signTeacherToken();
    const jobIds = new Set<string>();

    for (const [idx, sourceFormat] of (
      ['csv', 'xlsx', 'docx'] as const
    ).entries()) {
      const items = sampleItems.map((item) => ({
        ...item,
        content: `[${sourceFormat}] ${item.content}`,
      }));
      const idempotencyKey = `matrix-valid-${sourceFormat}-${idx}`;
      const fileName = `mau.${sourceFormat}`;
      const res = await postImport(
        {
          idempotencyKey,
          fileName,
          sourceFormat,
          items,
        },
        token,
      );
      expect(res.status).toBe(201);
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      const parsed = importQuestionDraftsResponseSchema.parse(await res.json());
      expect(parsed.replayed).toBe(false);
      expect(parsed.totalRows).toBe(4);
      expect(parsed.createdCount).toBe(4);
      expect(parsed.skippedCount).toBe(0);
      expect(parsed.skippedRowNumbers).toEqual([]);
      expect(parsed.createdQuestionIds).toHaveLength(4);
      jobIds.add(parsed.jobId);

      const lastCall = rpcCalls[rpcCalls.length - 1];
      expect(lastCall?.p_idempotency_key).toBe(idempotencyKey);
      expect(lastCall?.p_file_name).toBe(fileName);
      expect(lastCall?.p_source_format).toBe(sourceFormat);
    }
    expect(jobIds.size).toBe(3);
  });

  it('handles repeat imports twice: same idempotencyKey replays (200) and new idempotencyKey skips all duplicates (201)', async () => {
    const { seenFingerprints, rpcCalls } = installStatefulImportRpcMock();
    const token = await signTeacherToken();

    const firstRes = await postImport(
      {
        idempotencyKey: 'matrix-repeat-key-1',
        fileName: 'mau.csv',
        sourceFormat: 'csv',
        items: sampleItems,
      },
      token,
    );
    expect(firstRes.status).toBe(201);
    expect(firstRes.headers.get('Cache-Control')).toBe('no-store');
    const first = importQuestionDraftsResponseSchema.parse(
      await firstRes.json(),
    );
    expect(first.replayed).toBe(false);
    expect(first.totalRows).toBe(4);
    expect(first.createdCount).toBe(4);
    expect(first.skippedCount).toBe(0);
    expect(first.skippedRowNumbers).toEqual([]);
    expect(seenFingerprints.size).toBe(4);

    // Repeat #1: exact same idempotencyKey -> 200 replayed, same jobId, no new drafts.
    const replayRes = await postImport(
      {
        idempotencyKey: 'matrix-repeat-key-1',
        fileName: 'mau.csv',
        sourceFormat: 'csv',
        items: sampleItems,
      },
      token,
    );
    expect(replayRes.status).toBe(200);
    expect(replayRes.headers.get('Cache-Control')).toBe('no-store');
    const replay = importQuestionDraftsResponseSchema.parse(
      await replayRes.json(),
    );
    expect(replay.replayed).toBe(true);
    expect(replay.jobId).toBe(first.jobId);
    expect(replay.totalRows).toBe(4);
    expect(replay.createdCount).toBe(4);
    expect(replay.skippedCount).toBe(0);
    expect(replay.skippedRowNumbers).toEqual([]);
    expect(replay.createdQuestionIds).toEqual(first.createdQuestionIds);
    expect(seenFingerprints.size).toBe(4);

    // Repeat #2: new idempotencyKey with same normalized content (including NFD) -> 201, createdCount 0, all 4 skipped.
    const secondKeyRes = await postImport(
      {
        idempotencyKey: 'matrix-repeat-key-2',
        fileName: 'mau-copy.xlsx',
        sourceFormat: 'xlsx',
        items: sampleItems.map((item) => ({
          ...item,
          content: `  ${item.content.normalize('NFD').toUpperCase()}  `,
        })),
      },
      token,
    );
    expect(secondKeyRes.status).toBe(201);
    expect(secondKeyRes.headers.get('Cache-Control')).toBe('no-store');
    const secondKey = importQuestionDraftsResponseSchema.parse(
      await secondKeyRes.json(),
    );
    expect(secondKey.replayed).toBe(false);
    expect(secondKey.jobId).not.toBe(first.jobId);
    expect(secondKey.totalRows).toBe(4);
    expect(secondKey.createdCount).toBe(0);
    expect(secondKey.createdQuestionIds).toEqual([]);
    expect(secondKey.skippedCount).toBe(4);
    expect(secondKey.skippedRowNumbers).toEqual([2, 3, 4, 5]);
    expect(seenFingerprints.size).toBe(4);

    expect(rpcCalls.map((c) => c.p_source_format)).toEqual([
      'csv',
      'csv',
      'xlsx',
    ]);
    expect(rpcCalls.map((c) => c.p_file_name)).toEqual([
      'mau.csv',
      'mau.csv',
      'mau-copy.xlsx',
    ]);
    expect(rpcCalls.map((c) => c.p_idempotency_key)).toEqual([
      'matrix-repeat-key-1',
      'matrix-repeat-key-1',
      'matrix-repeat-key-2',
    ]);
  });
});
