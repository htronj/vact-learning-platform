import {
  authSessionResponseSchema,
  problemDetailsSchema,
} from '@vact/contracts';
import { exportJWK, generateKeyPair, SignJWT, type JWTPayload } from 'jose';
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

const userId = '00000000-0000-4000-8000-000000000001';
const route = '/api/v1/auth/session';
let project: string;
let signing: Awaited<ReturnType<typeof generateKeyPair>>;
let other: Awaited<ReturnType<typeof generateKeyPair>>;
let jwks: unknown;

async function token(claims: JWTPayload = {}, key = signing.privateKey) {
  return new SignJWT({
    iss: `${project}/auth/v1`,
    aud: 'authenticated',
    sub: userId,
    exp: Math.floor(Date.now() / 1000) + 60,
    ...claims,
  })
    .setProtectedHeader({ alg: 'ES256', kid: 'test-key' })
    .sign(key);
}

function request(authorization?: string, audience?: string) {
  return app.request(
    route,
    {
      headers: authorization ? { Authorization: authorization } : undefined,
    },
    { SUPABASE_URL: project, SUPABASE_AUTH_AUDIENCE: audience },
  );
}

async function expectUnauthorized(response: Response) {
  expect(response.status).toBe(401);
  expect(response.headers.get('Content-Type')).toContain(
    'application/problem+json',
  );
  expect(response.headers.get('WWW-Authenticate')).toMatch(/^Bearer\b/);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect(problemDetailsSchema.parse(await response.json())).toEqual({
    title: 'Unauthorized',
    code: 'UNAUTHORIZED',
    status: 401,
    requestId: response.headers.get('X-Request-Id'),
  });
}

describe('T013 authenticated session', () => {
  beforeAll(async () => {
    [signing, other] = await Promise.all([
      generateKeyPair('ES256'),
      generateKeyPair('ES256'),
    ]);
    jwks = {
      keys: [
        {
          ...(await exportJWK(signing.publicKey)),
          alg: 'ES256',
          kid: 'test-key',
          use: 'sig',
        },
      ],
    };
  });

  beforeEach(() => {
    project = `https://${crypto.randomUUID()}.example.test`;
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        expect(String(url)).toBe(`${project}/auth/v1/.well-known/jwks.json`);
        return Promise.resolve(Response.json(jwks));
      }),
    );
    vi.spyOn(console, 'info').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('publishes the protected session contract in OpenAPI', async () => {
    const response = await app.request(
      '/api/v1/openapi.json',
      {},
      { API_DOCS_ENABLED: 'true' },
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      paths: {
        [route]: {
          get: {
            security: [{ bearerAuth: [] }],
            responses: {
              200: { content: { 'application/json': {} } },
              401: { content: { 'application/problem+json': {} } },
              503: { content: { 'application/problem+json': {} } },
            },
          },
        },
      },
      components: {
        securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer' } },
      },
    });
  });

  it.each([undefined, 'Basic credentials', 'Bearer token, Bearer another'])(
    'returns Problem Details for missing or malformed authorization (%s)',
    async (value) => {
      await expectUnauthorized(await request(value));
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it('verifies a valid token, sets the user ID and reuses its JWKS cache', async () => {
    const authorization = `Bearer ${await token()}`;
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await request(authorization);
      expect(response.status).toBe(200);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(authSessionResponseSchema.parse(await response.json())).toEqual({
        userId,
      });
    }
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('accepts the configured audience', async () => {
    expect(
      (await request(`Bearer ${await token({ aud: 'vact-web' })}`, 'vact-web'))
        .status,
    ).toBe(200);
  });

  it.each([
    ['expired', { exp: 1 }],
    ['wrong issuer', { iss: 'https://other.example.test/auth/v1' }],
    ['wrong audience', { aud: 'other' }],
    ['missing expiration', { exp: undefined }],
    ['invalid subject', { sub: 'not-a-uuid' }],
    ['missing subject', { sub: undefined }],
  ] satisfies [string, JWTPayload][])(
    'rejects valid signatures with %s',
    async (_case, claims) => {
      await expectUnauthorized(await request(`Bearer ${await token(claims)}`));
    },
  );

  it('rejects the wrong signature', async () => {
    await expectUnauthorized(
      await request(`Bearer ${await token({}, other.privateKey)}`),
    );
  });

  it('rejects a symmetric algorithm before fetching JWKS', async () => {
    const jwt = await new SignJWT({})
      .setProtectedHeader({ alg: 'HS256' })
      .sign(new Uint8Array(32));
    await expectUnauthorized(await request(`Bearer ${jwt}`));
    expect(fetch).not.toHaveBeenCalled();
  });

  it('fails closed with a safe error when JWKS cannot be fetched', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new TypeError('lookup failed')),
    );
    const response = await request(`Bearer ${await token()}`);
    expect(response.status).toBe(503);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(problemDetailsSchema.parse(await response.json())).toMatchObject({
      code: 'AUTH_UNAVAILABLE',
      requestId: response.headers.get('X-Request-Id'),
    });
  });
});
