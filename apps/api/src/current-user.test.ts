import {
  currentUserResponseSchema,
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

const mePath = '/api/v1/me';

describe('T015.1 GET /api/v1/me', () => {
  let key: Awaited<ReturnType<typeof generateKeyPair>>;
  let otherKey: Awaited<ReturnType<typeof generateKeyPair>>;
  let jwks: { keys: unknown[] };
  let project: string;

  beforeAll(async () => {
    key = await generateKeyPair('ES256');
    otherKey = await generateKeyPair('ES256');
    jwks = {
      keys: [
        { ...(await exportJWK(key.publicKey)), kid: 'me-test', alg: 'ES256' },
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
      .setProtectedHeader({ alg: 'ES256', kid: 'me-test' })
      .setSubject(userId)
      .setIssuer(`${project}/auth/v1`)
      .setAudience('authenticated')
      .setExpirationTime(options.expiresAt ?? '2m')
      .sign((options.signer ?? key).privateKey);
  }

  function stubSupabase(profile: () => Response) {
    const lookup = vi.fn(
      async (request: Request, token: string | undefined) => {
        expect(request.method).toBe('POST');
        expect(request.headers.get('Authorization')).toBe(`Bearer ${token}`);
        expect(request.headers.get('Content-Profile')).toBe('api');
        return profile();
      },
    );
    let token: string | undefined;
    vi.stubGlobal(
      'fetch',
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init);
        const { pathname, origin } = new URL(request.url);
        expect(origin).toBe(project);
        if (pathname === '/auth/v1/.well-known/jwks.json')
          return Response.json(jwks);
        expect(pathname).toBe('/rest/v1/rpc/get_current_profile');
        return lookup(request, token);
      },
    );
    return {
      lookup,
      request(authorization?: string) {
        token = authorization?.replace(/^Bearer /, '');
        return app.request(
          mePath,
          {
            headers: authorization
              ? { Authorization: authorization }
              : undefined,
          },
          {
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

  it('returns the caller profile and roles for a valid session', async () => {
    const userId = crypto.randomUUID();
    const { request, lookup } = stubSupabase(() =>
      Response.json([
        {
          user_id: userId,
          full_name: 'Học sinh thử',
          roles: ['Student', 'Teacher', 'Admin'],
        },
      ]),
    );

    const response = await request(`Bearer ${await sign(userId)}`);

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const body: unknown = await response.json();
    expect(currentUserResponseSchema.strict().parse(body)).toEqual({
      userId,
      fullName: 'Học sinh thử',
      roles: ['Student', 'Teacher', 'Admin'],
    });
    expect(lookup).toHaveBeenCalledOnce();
  });

  it('keeps a missing name and empty role list', async () => {
    const userId = crypto.randomUUID();
    const { request } = stubSupabase(() =>
      Response.json([{ user_id: userId, full_name: null, roles: [] }]),
    );

    const response = await request(`Bearer ${await sign(userId)}`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      userId,
      fullName: null,
      roles: [],
    });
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
  ])('rejects %s with 401 before reading the profile', async (_, header) => {
    const { request, lookup } = stubSupabase(() => Response.json([]));

    const response = await request(await header());

    await expectProblem(response, 401, 'UNAUTHORIZED');
    expect(response.headers.get('WWW-Authenticate')).toMatch(/^Bearer/);
    expect(lookup).not.toHaveBeenCalled();
  });

  it('returns 404 when the caller has no profile', async () => {
    const { request } = stubSupabase(() => Response.json([]));

    const response = await request(`Bearer ${await sign(crypto.randomUUID())}`);

    await expectProblem(response, 404, 'PROFILE_NOT_FOUND');
  });

  it.each([
    [
      'the RPC fails',
      () => Response.json({ message: 'failure' }, { status: 500 }),
    ],
    [
      'the RPC returns an invalid row',
      () => Response.json([{ user_id: 'not-a-uuid', full_name: 1, roles: [] }]),
    ],
    [
      'the RPC returns an unknown role',
      () =>
        Response.json([
          { user_id: crypto.randomUUID(), full_name: null, roles: ['Retired'] },
        ]),
    ],
    [
      'the profile belongs to another user',
      () =>
        Response.json([
          { user_id: crypto.randomUUID(), full_name: null, roles: ['Admin'] },
        ]),
    ],
  ])('returns 503 when %s', async (_, profile) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { request } = stubSupabase(profile);

    const response = await request(`Bearer ${await sign(crypto.randomUUID())}`);

    await expectProblem(response, 503, 'PROFILE_UNAVAILABLE');
  });

  it('documents the route in OpenAPI', async () => {
    const response = await app.request('/api/v1/openapi.json');
    const document = (await response.json()) as {
      paths: Record<
        string,
        { get?: { security?: unknown; responses: object } }
      >;
    };
    const operation = document.paths[mePath]?.get;

    expect(operation?.security).toEqual([{ bearerAuth: [] }]);
    expect(Object.keys(operation?.responses ?? {})).toEqual([
      '200',
      '401',
      '404',
      '503',
    ]);
  });
});
