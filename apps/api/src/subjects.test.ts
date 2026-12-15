import { problemDetailsSchema, subjectsResponseSchema } from '@vact/contracts';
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

const subjectsPath = '/api/v1/subjects';

const seededRowsOutOfOrder = [
  {
    id: '00000000-0000-4000-8000-000000000103',
    code: 'math',
    name: 'Toán học',
    sort_order: 3,
  },
  {
    id: '00000000-0000-4000-8000-000000000101',
    code: 'vi',
    name: 'Tiếng Việt',
    sort_order: 1,
  },
  {
    id: '00000000-0000-4000-8000-000000000104',
    code: 'sci',
    name: 'Tư duy khoa học',
    sort_order: 4,
  },
  {
    id: '00000000-0000-4000-8000-000000000102',
    code: 'en',
    name: 'Tiếng Anh',
    sort_order: 2,
  },
];

describe('T016.3 GET /api/v1/subjects', () => {
  let key: Awaited<ReturnType<typeof generateKeyPair>>;
  let otherKey: Awaited<ReturnType<typeof generateKeyPair>>;
  let jwks: { keys: unknown[] };
  let project: string;

  beforeAll(async () => {
    key = await generateKeyPair('ES256');
    otherKey = await generateKeyPair('ES256');
    jwks = {
      keys: [
        {
          ...(await exportJWK(key.publicKey)),
          kid: 'subjects-test',
          alg: 'ES256',
        },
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

  function sign(
    userId: string,
    options: { signer?: typeof key; expiresAt?: string | number } = {},
  ) {
    return new SignJWT({ role: 'authenticated' })
      .setProtectedHeader({ alg: 'ES256', kid: 'subjects-test' })
      .setSubject(userId)
      .setIssuer(`${project}/auth/v1`)
      .setAudience('authenticated')
      .setExpirationTime(options.expiresAt ?? '2m')
      .sign((options.signer ?? key).privateKey);
  }

  function stubSupabase(subjectsReply: () => Response) {
    const lookup = vi.fn(
      async (request: Request, token: string | undefined) => {
        expect(request.method).toBe('GET');
        expect(request.headers.get('Authorization')).toBe(`Bearer ${token}`);
        expect(request.headers.get('Accept-Profile')).toBe('api');
        const url = new URL(request.url);
        expect(url.searchParams.get('select')).toBe('id,name,code,sort_order');
        expect(url.searchParams.getAll('order')).toEqual([
          'sort_order.asc,id.asc',
        ]);
        return subjectsReply();
      },
    );
    let token: string | undefined;
    vi.stubGlobal(
      'fetch',
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init);
        const { pathname, origin } = new URL(request.url);
        expect(origin).toBe(project);
        if (pathname === '/auth/v1/.well-known/jwks.json') {
          return Response.json(jwks);
        }
        expect(pathname).toBe('/rest/v1/subjects');
        return lookup(request, token);
      },
    );
    return {
      lookup,
      request(
        authorization?: string,
        envOverride?: {
          SUPABASE_URL?: string;
          SUPABASE_PUBLISHABLE_KEY?: string;
        },
      ) {
        token = authorization?.replace(/^Bearer /, '');
        return app.request(
          subjectsPath,
          {
            headers: authorization
              ? { Authorization: authorization }
              : undefined,
          },
          envOverride ?? {
            SUPABASE_URL: project,
            SUPABASE_PUBLISHABLE_KEY: 'test-publishable-key',
          },
        );
      },
    };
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
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const body = problemDetailsSchema.parse(await response.json());
    expect(body).toMatchObject({ status, code });
    expect(body.requestId).toBe(response.headers.get('X-Request-Id'));
  }

  it('returns the four subjects ordered by sortOrder for a valid session', async () => {
    const userId = crypto.randomUUID();
    const { request, lookup } = stubSupabase(() =>
      Response.json(seededRowsOutOfOrder),
    );

    const response = await request(`Bearer ${await sign(userId)}`);

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const body: unknown = await response.json();
    expect(subjectsResponseSchema.strict().parse(body)).toEqual({
      items: [
        {
          id: '00000000-0000-4000-8000-000000000101',
          code: 'vi',
          name: 'Tiếng Việt',
          sortOrder: 1,
        },
        {
          id: '00000000-0000-4000-8000-000000000102',
          code: 'en',
          name: 'Tiếng Anh',
          sortOrder: 2,
        },
        {
          id: '00000000-0000-4000-8000-000000000103',
          code: 'math',
          name: 'Toán học',
          sortOrder: 3,
        },
        {
          id: '00000000-0000-4000-8000-000000000104',
          code: 'sci',
          name: 'Tư duy khoa học',
          sortOrder: 4,
        },
      ],
    });
    expect(lookup).toHaveBeenCalledOnce();
  });

  it('breaks equal sortOrder ties deterministically by id', async () => {
    const userId = crypto.randomUUID();
    const { request } = stubSupabase(() =>
      Response.json([
        {
          id: '00000000-0000-4000-8000-000000000109',
          code: 'b',
          name: 'Phần B',
          sort_order: 1,
        },
        {
          id: '00000000-0000-4000-8000-000000000101',
          code: 'a',
          name: 'Phần A',
          sort_order: 1,
        },
      ]),
    );

    const response = await request(`Bearer ${await sign(userId)}`);

    expect(response.status).toBe(200);
    const parsed = subjectsResponseSchema.parse(await response.json());
    expect(parsed.items.map((item) => item.code)).toEqual(['a', 'b']);
  });

  it.each([
    ['no token', async () => undefined],
    ['a malformed header', async () => 'Basic abc'],
    [
      'an expired token',
      async () =>
        `Bearer ${await sign(crypto.randomUUID(), {
          expiresAt: Math.floor(Date.now() / 1000) - 60,
        })}`,
    ],
    [
      'a token signed by another key',
      async () =>
        `Bearer ${await sign(crypto.randomUUID(), { signer: otherKey })}`,
    ],
  ])('rejects %s with 401 before querying subjects', async (_, header) => {
    const { request, lookup } = stubSupabase(() => Response.json([]));

    const response = await request(await header());

    await expectProblem(response, 401, 'UNAUTHORIZED');
    expect(response.headers.get('WWW-Authenticate')).toMatch(/^Bearer/);
    expect(lookup).not.toHaveBeenCalled();
  });

  it.each([
    [
      'Supabase query fails',
      () => Response.json({ message: 'db error' }, { status: 500 }),
      undefined,
    ],
    [
      'Supabase returns an invalid row',
      () =>
        Response.json([
          { id: 'bad-id', code: '', name: 'Toán', sort_order: -1 },
        ]),
      undefined,
    ],
    ['Supabase returns a null row', () => Response.json([null]), undefined],
    [
      'Supabase returns a non-array payload',
      () => Response.json({ items: [] }),
      undefined,
    ],
    [
      'Supabase publishable key binding is missing',
      () => Response.json([]),
      { SUPABASE_URL: 'valid' },
    ],
  ])('returns 503 when %s', async (_, reply, envOverride) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { request } = stubSupabase(reply);

    const response = await request(
      `Bearer ${await sign(crypto.randomUUID())}`,
      envOverride
        ? { SUPABASE_URL: project, SUPABASE_PUBLISHABLE_KEY: undefined }
        : undefined,
    );

    await expectProblem(response, 503, 'SUBJECTS_UNAVAILABLE');
  });

  it('documents GET /api/v1/subjects in OpenAPI', async () => {
    const response = await app.request('/api/v1/openapi.json');
    expect(response.status).toBe(200);
    const document = (await response.json()) as {
      paths: Record<
        string,
        {
          get?: {
            security?: unknown;
            responses: Record<string, { content?: Record<string, unknown> }>;
          };
        }
      >;
    };
    const operation = document.paths[subjectsPath]?.get;

    expect(operation?.security).toEqual([{ bearerAuth: [] }]);
    expect(Object.keys(operation?.responses ?? {})).toEqual([
      '200',
      '401',
      '503',
    ]);
    expect(operation?.responses['200']?.content).toHaveProperty(
      'application/json',
    );
    expect(operation?.responses['401']?.content).toHaveProperty(
      'application/problem+json',
    );
    expect(operation?.responses['503']?.content).toHaveProperty(
      'application/problem+json',
    );
  });
});
