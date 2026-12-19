import {
  problemDetailsSchema,
  resourceAccessResponseSchema,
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

const route = '/api/v1/resources/{id}/access-url';
const bookmarkRoute = '/api/v1/resources/{id}/bookmark';
const studentId = '00000000-0000-4000-8000-000000002901';
const resourceId = '00000000-0000-4000-8000-000000002921';
const objectKey = `${resourceId}.pdf`;
const publishableKey = 'test-publishable-key';
const secretKey = 'sb_secret_test_fixture';
const signingPath = `/object/sign/documents/${objectKey}`;
const externalUrl = 'https://example.test/lesson';

const publishedFile = {
  id: resourceId,
  title: 'Đề cương / "toán"\r\n & #',
  resource_type: 'document',
  storage_path: objectKey,
  external_url: null,
  file_type: 'application/pdf',
};

describe('T020.7 resource access', () => {
  let key: Awaited<ReturnType<typeof generateKeyPair>>;
  let jwks: { keys: unknown[] };
  let project: string;
  let token: string;

  beforeAll(async () => {
    key = await generateKeyPair('ES256');
    jwks = {
      keys: [
        {
          ...(await exportJWK(key.publicKey)),
          kid: 'access-test',
          alg: 'ES256',
        },
      ],
    };
  });

  beforeEach(async () => {
    project = `https://${crypto.randomUUID()}.example.test`;
    token = await new SignJWT({ role: 'authenticated' })
      .setProtectedHeader({ alg: 'ES256', kid: 'access-test' })
      .setSubject(studentId)
      .setIssuer(`${project}/auth/v1`)
      .setAudience('authenticated')
      .setExpirationTime('2m')
      .sign(key.privateKey);
    vi.spyOn(console, 'info').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function stub(
    lookup = Response.json([publishedFile]),
    signing = Response.json({
      signedURL: `${signingPath}?token=storage-signature`,
    }),
  ) {
    const calls: Request[] = [];
    vi.stubGlobal(
      'fetch',
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init);
        const { origin, pathname } = new URL(request.url);
        if (
          origin === project &&
          pathname === '/auth/v1/.well-known/jwks.json'
        ) {
          return Response.json(jwks);
        }
        calls.push(request);
        if (
          origin === project &&
          [
            '/rest/v1/rpc/get_resource_access',
            '/rest/v1/rpc/set_resource_bookmark',
          ].includes(pathname)
        ) {
          return lookup;
        }
        if (origin === project && pathname === `/storage/v1${signingPath}`) {
          return signing;
        }
        throw new Error('Unexpected fetch');
      },
    );
    return calls;
  }

  function get(
    options: {
      id?: string;
      query?: string;
      auth?: boolean;
      key?: string | null;
      bookmark?: 'PUT' | 'DELETE';
    } = {},
  ) {
    return app.request(
      (options.bookmark ? bookmarkRoute : route).replace(
        '{id}',
        options.id ?? resourceId,
      ) + (options.query ?? ''),
      {
        method: options.bookmark,
        headers:
          options.auth === false ? {} : { Authorization: `Bearer ${token}` },
      },
      {
        SUPABASE_URL: project,
        SUPABASE_PUBLISHABLE_KEY: publishableKey,
        SUPABASE_SECRET_KEY:
          options.key === null ? undefined : (options.key ?? secretKey),
      },
    );
  }

  async function expectProblem(
    response: Response,
    status: number,
    code: string,
  ) {
    expect(response.status).toBe(status);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(response.headers.get('Content-Type')).toContain(
      'application/problem+json',
    );
    const body = await response.text();
    expect(problemDetailsSchema.parse(JSON.parse(body))).toMatchObject({
      status,
      code,
      requestId: response.headers.get('X-Request-Id'),
    });
    return body;
  }

  it('looks up the published file with the student token before signing an attachment', async () => {
    const calls = stub();
    const response = await get({ query: '?disposition=inline' });
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(calls.map(({ url }) => new URL(url).pathname)).toEqual([
      '/rest/v1/rpc/get_resource_access',
      `/storage/v1${signingPath}`,
    ]);
    const [lookup, signing] = calls;
    expect(lookup?.headers.get('Content-Profile')).toBe('api');
    expect(lookup?.headers.get('apikey')).toBe(publishableKey);
    expect(lookup?.headers.get('Authorization')).toBe(`Bearer ${token}`);
    expect(await lookup?.json()).toEqual({ p_resource_id: resourceId });
    expect(signing?.method).toBe('POST');
    expect(signing?.headers.get('apikey')).toBe(secretKey);
    expect(signing?.headers.get('Authorization')).not.toBe(`Bearer ${token}`);
    expect(signing?.redirect).toBe('manual');
    expect(await signing?.json()).toEqual({ expiresIn: 300 });

    const body: unknown = await response.json();
    const result = resourceAccessResponseSchema.parse(body);
    const url = new URL(result.url);
    expect(url.origin).toBe(project);
    expect(url.pathname).toBe(`/storage/v1${signingPath}`);
    expect(url.searchParams.get('token')).toBe('storage-signature');
    expect(url.searchParams.get('download')).toBe('De-cuong-toan.pdf');
    expect(body).toEqual({
      kind: 'file',
      url: url.href,
      fileType: 'application/pdf',
      expiresInSeconds: 300,
    });
    expect(JSON.stringify(body)).not.toContain(secretKey);
    response.headers.forEach((value) => expect(value).not.toContain(secretKey));
  });

  it('refuses a signed URL for a different object', async () => {
    stub(
      Response.json([publishedFile]),
      Response.json({
        signedURL: '/object/sign/documents/other.pdf?token=storage-signature',
      }),
    );
    const response = await get();
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      code: 'RESOURCES_UNAVAILABLE',
    });
  });

  it('signs a PDF preview on the Storage origin without the attachment option', async () => {
    const calls = stub();
    const response = await get({ query: '?purpose=preview' });
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    const result = resourceAccessResponseSchema.parse(await response.json());
    expect(result.kind).toBe('file');
    expect(result.url).toBe(
      `${project}/storage/v1${signingPath}?token=storage-signature`,
    );
    expect(calls).toHaveLength(2);
    expect(await calls[1]?.json()).toEqual({ expiresIn: 300 });
  });

  it.each([
    { file_type: 'image/png', resource_type: 'image' },
    {
      file_type: null,
      resource_type: 'link',
      storage_path: null,
      external_url: externalUrl,
    },
  ])('refuses to sign a preview for $resource_type', async (fields) => {
    const calls = stub(Response.json([{ ...publishedFile, ...fields }]));
    await expectProblem(
      await get({ query: '?purpose=preview' }),
      400,
      'INVALID_RESOURCE_QUERY',
    );
    expect(calls).toHaveLength(1);
  });

  it('rejects an unknown access purpose before querying the RPC', async () => {
    const calls = stub();
    await expectProblem(
      await get({ query: '?purpose=inline' }),
      400,
      'INVALID_RESOURCE_QUERY',
    );
    expect(calls).toHaveLength(0);
  });

  it.each(['PUT', 'DELETE'] as const)(
    '%s maps bookmark state to the caller-scoped RPC',
    async (bookmark) => {
      const calls = stub(new Response(null, { status: 204 }));
      const response = await get({ bookmark });
      expect(response.status).toBe(204);
      expect(response.headers.get('Cache-Control')).toBe('private, no-store');
      expect(await response.text()).toBe('');
      expect(calls).toHaveLength(1);
      const [request] = calls;
      expect(new URL(request!.url).pathname).toBe(
        '/rest/v1/rpc/set_resource_bookmark',
      );
      expect(request?.headers.get('Content-Profile')).toBe('api');
      expect(request?.headers.get('Authorization') === `Bearer ${token}`).toBe(
        true,
      );
      expect(await request?.json()).toEqual({
        p_resource_id: resourceId,
        p_saved: bookmark === 'PUT',
      });
    },
  );

  it.each(['PUT', 'DELETE'] as const)(
    '%s refuses an unreadable resource and requires authentication',
    async (bookmark) => {
      const calls = stub(
        Response.json(
          { code: 'P0002', message: 'Resource not found' },
          { status: 404 },
        ),
      );
      await expectProblem(
        await get({ bookmark, auth: false }),
        401,
        'UNAUTHORIZED',
      );
      expect(calls).toHaveLength(0);
      await expectProblem(await get({ bookmark }), 404, 'RESOURCE_NOT_FOUND');
      expect(calls).toHaveLength(1);
    },
  );

  it('returns an external link without using a privileged client or requiring a key', async () => {
    const calls = stub(
      Response.json([
        {
          ...publishedFile,
          resource_type: 'link',
          storage_path: null,
          external_url: externalUrl,
          file_type: null,
        },
      ]),
    );
    const response = await get({ key: null });
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(await response.json()).toEqual({ kind: 'link', url: externalUrl });
    expect(calls.map(({ url }) => new URL(url).pathname)).toEqual([
      '/rest/v1/rpc/get_resource_access',
    ]);
  });

  it('returns 404 when the resource is outside the caller scope, without signing', async () => {
    const calls = stub(Response.json([]));
    await expectProblem(await get(), 404, 'RESOURCE_NOT_FOUND');
    expect(calls.map(({ url }) => new URL(url).pathname)).toEqual([
      '/rest/v1/rpc/get_resource_access',
    ]);
  });

  it('returns 503 for a stored file without a server key', async () => {
    const calls = stub();
    await expectProblem(await get({ key: null }), 503, 'RESOURCES_UNAVAILABLE');
    expect(calls.map(({ url }) => new URL(url).pathname)).toEqual([
      '/rest/v1/rpc/get_resource_access',
    ]);
  });

  it('returns 503 without exposing service details in errors or logs', async () => {
    const calls = stub(
      undefined,
      Response.json({ message: secretKey }, { status: 500 }),
    );
    const response = await get();
    const body = await expectProblem(response, 503, 'RESOURCES_UNAVAILABLE');
    expect(calls).toHaveLength(2);
    expect(body).not.toContain(secretKey);
    response.headers.forEach((value) => expect(value).not.toContain(secretKey));
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain(
      secretKey,
    );
    expect(JSON.stringify(vi.mocked(console.info).mock.calls)).not.toContain(
      secretKey,
    );
  });

  it('uses legacy JWT service authorization and rejects signing redirects', async () => {
    const legacyKey = 'legacy-service-key-fixture';
    const calls = stub(
      undefined,
      Response.redirect('https://other.example.test/'),
    );
    await expectProblem(
      await get({ key: legacyKey }),
      503,
      'RESOURCES_UNAVAILABLE',
    );
    expect(calls).toHaveLength(2);
    expect(calls[1]?.headers.get('apikey')).toBe(legacyKey);
    expect(calls[1]?.headers.get('Authorization')).toBe(`Bearer ${legacyKey}`);
    expect(calls[1]?.redirect).toBe('manual');
  });

  it('returns 400 for a bad id and 401 without a token before querying the RPC', async () => {
    const calls = stub();
    await expectProblem(
      await get({ id: 'bad' }),
      400,
      'INVALID_RESOURCE_INPUT',
    );
    await expectProblem(await get({ auth: false }), 401, 'UNAUTHORIZED');
    expect(calls).toHaveLength(0);
  });

  it('documents the endpoint and its responses in OpenAPI', async () => {
    const response = await app.request('/api/v1/openapi.json');
    expect(response.status).toBe(200);
    const spec = (await response.json()) as {
      paths: Record<
        string,
        Partial<Record<'get' | 'put' | 'delete', { responses: object }>>
      >;
    };
    const operation = spec.paths[route]?.get;
    expect(operation).toMatchObject({
      parameters: [
        { name: 'id', in: 'path', required: true },
        {
          name: 'purpose',
          in: 'query',
          schema: { enum: ['download', 'preview'], default: 'download' },
        },
      ],
      security: [{ bearerAuth: [] }],
    });
    expect(Object.keys(operation?.responses ?? {})).toEqual([
      '200',
      '400',
      '401',
      '404',
      '503',
    ]);
    for (const method of ['put', 'delete'] as const) {
      const bookmark = spec.paths[bookmarkRoute]?.[method];
      expect(bookmark).toMatchObject({
        parameters: [{ name: 'id', in: 'path', required: true }],
        security: [{ bearerAuth: [] }],
      });
      expect(Object.keys(bookmark?.responses ?? {})).toEqual([
        '204',
        '400',
        '401',
        '404',
        '503',
      ]);
    }
  });
});
