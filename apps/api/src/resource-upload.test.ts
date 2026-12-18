import {
  problemDetailsSchema,
  resourceUploadResponseSchema,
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

const teacher = '00000000-0000-4000-8000-000000000003';
const uploadPath = '/api/v1/admin/resources/upload-url';
const resourceId = '6f2b1c3e-1a2b-4c3d-8e9f-0a1b2c3d4e5f';
const objectKey = `${resourceId}.pdf`;
const pdfInput = {
  title: 'Đề cương hình học',
  resourceType: 'document',
  fileType: 'application/pdf',
  fileSize: 120_000,
};

describe('T020.3 resource upload URL', () => {
  let key: Awaited<ReturnType<typeof generateKeyPair>>;
  let jwks: { keys: unknown[] };
  let project: string;

  beforeAll(async () => {
    key = await generateKeyPair('ES256');
    jwks = {
      keys: [
        { ...(await exportJWK(key.publicKey)), kid: 'res-test', alg: 'ES256' },
      ],
    };
  });

  beforeEach(() => {
    project = `https://${crypto.randomUUID()}.example.test`;
    vi.spyOn(console, 'info').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const sign = (userId: string) =>
    new SignJWT({ role: 'authenticated' })
      .setProtectedHeader({ alg: 'ES256', kid: 'res-test' })
      .setSubject(userId)
      .setIssuer(`${project}/auth/v1`)
      .setAudience('authenticated')
      .setExpirationTime('2m')
      .sign(key.privateKey);

  function stubSupabase(
    role: Role,
    options: { rpcError?: { code: string }; signFails?: boolean } = {},
  ) {
    const rpcCalls: unknown[] = [];
    const signCalls: string[] = [];
    vi.stubGlobal(
      'fetch',
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init);
        const url = new URL(request.url);
        if (url.pathname === '/auth/v1/.well-known/jwks.json') {
          return Response.json(jwks);
        }
        if (url.pathname === '/rest/v1/rpc/has_current_role') {
          const { role_name: asked } = (await request.json()) as {
            role_name: string;
          };
          return Response.json(asked === role);
        }
        expect(request.headers.get('Authorization')).toMatch(/^Bearer ey/);
        if (url.pathname === '/rest/v1/rpc/start_resource_upload') {
          expect(request.headers.get('Content-Profile')).toBe('api');
          rpcCalls.push(await request.json());
          return options.rpcError
            ? Response.json(
                { ...options.rpcError, message: 'refused' },
                { status: 400 },
              )
            : Response.json([
                { resource_id: resourceId, object_key: objectKey },
              ]);
        }
        if (url.pathname.startsWith('/storage/v1/object/upload/sign/')) {
          signCalls.push(url.pathname);
          // A signed URL must never allow overwriting an existing object.
          expect(request.headers.get('x-upsert')).not.toBe('true');
          return options.signFails
            ? Response.json({ statusCode: '403' }, { status: 403 })
            : Response.json({
                url: `/object/upload/sign/temporary-uploads/${objectKey}?token=signed`,
              });
        }
        throw new Error(`Unexpected ${request.method} ${url.pathname}`);
      },
    );
    return { rpcCalls, signCalls };
  }

  async function call(userId: string | undefined, body: unknown) {
    const headers = new Headers({ 'Content-Type': 'application/json' });
    if (userId) headers.set('Authorization', `Bearer ${await sign(userId)}`);
    return app.request(
      uploadPath,
      { method: 'POST', headers, body: JSON.stringify(body) },
      {
        SUPABASE_URL: project,
        SUPABASE_PUBLISHABLE_KEY: 'test-publishable-key',
      },
    );
  }

  async function expectProblem(
    response: Response,
    status: number,
    code: string,
  ) {
    expect(response.status).toBe(status);
    expect(response.headers.get('Content-Type')).toContain(
      'application/problem+json',
    );
    expect(problemDetailsSchema.parse(await response.json())).toMatchObject({
      status,
      code,
    });
  }

  it('issues a signed URL for the key the database generated', async () => {
    const { rpcCalls, signCalls } = stubSupabase('Teacher');
    const response = await call(teacher, pdfInput);
    expect(response.status).toBe(201);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const body = resourceUploadResponseSchema.parse(await response.json());
    expect(body).toMatchObject({
      resourceId,
      bucket: 'temporary-uploads',
      objectKey,
      expiresInSeconds: 7200,
    });
    expect(body.uploadUrl).toBe(
      `${project}/storage/v1/object/upload/sign/temporary-uploads/${objectKey}?token=signed`,
    );
    expect(rpcCalls).toEqual([
      {
        p_title: 'Đề cương hình học',
        p_description: '',
        p_resource_type: 'document',
        p_file_type: 'application/pdf',
        p_file_size: 120_000,
      },
    ]);
    expect(signCalls).toEqual([
      `/storage/v1/object/upload/sign/temporary-uploads/${objectKey}`,
    ]);
  });

  it('never lets the caller choose the path', async () => {
    const { rpcCalls } = stubSupabase('Teacher');
    for (const extra of [
      { objectKey: '../documents/evil.pdf' },
      { path: 'mine.pdf' },
      { bucket: 'documents' },
    ]) {
      await expectProblem(
        await call(teacher, { ...pdfInput, ...extra }),
        400,
        'INVALID_RESOURCE_INPUT',
      );
    }
    expect(rpcCalls).toHaveLength(0);
  });

  it('rejects unsupported types, mismatches and sizes', async () => {
    const { rpcCalls } = stubSupabase('Teacher');
    for (const body of [
      { ...pdfInput, fileType: 'application/x-msdownload' },
      { ...pdfInput, fileType: 'image/svg+xml', resourceType: 'image' },
      { ...pdfInput, fileType: 'image/png' },
      { ...pdfInput, resourceType: 'image' },
      { ...pdfInput, fileSize: 0 },
      { ...pdfInput, fileSize: 52_428_801 },
      { ...pdfInput, title: '   ' },
    ]) {
      await expectProblem(
        await call(teacher, body),
        400,
        'INVALID_RESOURCE_INPUT',
      );
    }
    expect(rpcCalls).toHaveLength(0);
  });

  it('maps a database refusal to 400', async () => {
    stubSupabase('Teacher', { rpcError: { code: '22023' } });
    await expectProblem(
      await call(teacher, pdfInput),
      400,
      'INVALID_RESOURCE_INPUT',
    );
  });

  it('answers 429 when the caller has too many unfinished uploads', async () => {
    const { signCalls } = stubSupabase('Teacher', {
      rpcError: { code: '54000' },
    });
    await expectProblem(
      await call(teacher, pdfInput),
      429,
      'RESOURCE_UPLOAD_LIMIT',
    );
    expect(signCalls).toHaveLength(0);
  });

  it('keeps students out without touching the database or storage', async () => {
    const { rpcCalls, signCalls } = stubSupabase('Student');
    await expectProblem(
      await call(crypto.randomUUID(), pdfInput),
      403,
      'FORBIDDEN',
    );
    expect(rpcCalls).toHaveLength(0);
    expect(signCalls).toHaveLength(0);
  });

  it('requires a bearer token', async () => {
    stubSupabase('Teacher');
    await expectProblem(await call(undefined, pdfInput), 401, 'UNAUTHORIZED');
  });

  it('answers 503 when storage cannot sign', async () => {
    stubSupabase('Admin', { signFails: true });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await expectProblem(
      await call(teacher, pdfInput),
      503,
      'RESOURCES_UNAVAILABLE',
    );
  });

  it('documents the route in OpenAPI', async () => {
    const response = await app.request('/api/v1/openapi.json');
    const spec = (await response.json()) as {
      paths: Record<string, Record<string, { responses: object }>>;
    };
    expect(Object.keys(spec.paths[uploadPath]?.post?.responses ?? {})).toEqual(
      expect.arrayContaining(['201', '400', '401', '403', '429', '503']),
    );
  });

  it('documents separate file types for documents and images in OpenAPI', async () => {
    const response = await app.request('/api/v1/openapi.json');
    expect(response.status).toBe(200);

    type StringSchema = { const?: string; enum?: string[] };
    type Branch = {
      properties: { resourceType: StringSchema; fileType: StringSchema };
    };
    type Operation = {
      requestBody?: {
        content: Record<
          string,
          { schema: { oneOf?: Branch[]; anyOf?: Branch[] } }
        >;
      };
    };
    const spec = (await response.json()) as {
      paths: Record<string, { post?: Operation }>;
    };
    const schema =
      spec.paths[uploadPath]?.post?.requestBody?.content['application/json']
        ?.schema;
    const branches = schema?.oneOf ?? schema?.anyOf;
    expect(branches).toHaveLength(2);
    expect(
      branches?.map(({ properties: { resourceType, fileType } }) => ({
        resourceTypes: resourceType.enum ?? [resourceType.const],
        fileTypes: fileType.enum ?? [fileType.const],
      })),
    ).toEqual(
      expect.arrayContaining([
        { resourceTypes: ['document'], fileTypes: ['application/pdf'] },
        {
          resourceTypes: ['image'],
          fileTypes: ['image/png', 'image/jpeg', 'image/webp'],
        },
      ]),
    );
  });
});
