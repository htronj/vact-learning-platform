import {
  adminAccessResponseSchema,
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

const roles = ['Guest', 'Student', 'Teacher', 'Admin'] as const;
const accessPath = '/api/v1/admin/access';
const sessionPath = '/api/v1/auth/session';
const previewPath = '/api/v1/preview/examples';
const docsPath = '/api/v1/docs';
const routes = [
  '/api/health',
  '/api/v1/health',
  '/api/v1/openapi.json',
  docsPath,
  previewPath,
  sessionPath,
  accessPath,
];

describe('T014 API role matrix', () => {
  let key: Awaited<ReturnType<typeof generateKeyPair>>;
  let jwks: { keys: unknown[] };
  let project: string;

  beforeAll(async () => {
    key = await generateKeyPair('ES256');
    jwks = {
      keys: [
        { ...(await exportJWK(key.publicKey)), kid: 'role-test', alg: 'ES256' },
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

  async function prepare(role: (typeof roles)[number], roleResult?: Response) {
    const userId = crypto.randomUUID();
    const token =
      role === 'Guest'
        ? undefined
        : await new SignJWT({
            role: 'authenticated',
            app_metadata: { role: role === 'Student' ? 'Admin' : 'Student' },
          })
            .setProtectedHeader({ alg: 'ES256', kid: 'role-test' })
            .setSubject(userId)
            .setIssuer(`${project}/auth/v1`)
            .setAudience('authenticated')
            .setExpirationTime('2m')
            .sign(key.privateKey);
    const lookup = vi.fn(() => roleResult ?? Response.json(role === 'Admin'));
    vi.stubGlobal(
      'fetch',
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init);
        const { pathname, origin } = new URL(request.url);
        expect(origin).toBe(project);
        if (pathname === '/auth/v1/.well-known/jwks.json')
          return Response.json(jwks);
        if (pathname === '/rest/v1/preview_examples')
          return Response.json([{ id: 1, title: 'Fixture' }]);
        expect(pathname).toBe('/rest/v1/rpc/has_current_role');
        expect(request.headers.get('Authorization')).toBe(`Bearer ${token}`);
        expect(request.headers.get('Content-Profile')).toBe('api');
        expect(await request.json()).toEqual({ role_name: 'Admin' });
        return lookup();
      },
    );

    function request(path: string, method = 'GET', docsEnabled = true) {
      return app.request(
        path,
        {
          method,
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        },
        {
          API_DOCS_ENABLED: String(docsEnabled),
          SUPABASE_URL: project,
          SUPABASE_PUBLISHABLE_KEY: 'test-publishable-key',
        },
      );
    }
    return { request, lookup, userId };
  }

  it.each(roles)('matches read and write permissions for %s', async (role) => {
    const { request, lookup, userId } = await prepare(role);
    for (const path of routes) {
      const expected =
        path === accessPath && role !== 'Admin'
          ? role === 'Guest'
            ? 401
            : 403
          : path === sessionPath && role === 'Guest'
            ? 401
            : 200;
      const response = await request(path);
      expect(response.status, path).toBe(expected);
      if (expected === 401 || expected === 403) {
        expect(response.headers.get('Content-Type')).toContain(
          'application/problem+json',
        );
        expect(response.headers.get('Cache-Control')).toBe('no-store');
        expect(problemDetailsSchema.parse(await response.json())).toMatchObject(
          {
            status: expected,
            code: expected === 403 ? 'FORBIDDEN' : 'UNAUTHORIZED',
            requestId: response.headers.get('X-Request-Id'),
          },
        );
      } else if (path === accessPath) {
        expect(adminAccessResponseSchema.parse(await response.json())).toEqual({
          allowed: true,
        });
      } else if (path === sessionPath) {
        expect(await response.json()).toEqual({ userId });
      }
      expect((await request(path, 'POST')).status, path).toBe(404);
    }
    expect((await request(docsPath, 'GET', false)).status).toBe(404);
    expect(lookup).toHaveBeenCalledTimes(role === 'Guest' ? 0 : 1);
  });

  it('fails closed when the role lookup fails', async () => {
    const { request } = await prepare(
      'Admin',
      Response.json({ message: 'Internal fixture detail' }, { status: 500 }),
    );
    const response = await request(accessPath);
    expect(response.status).toBe(503);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.json()).toEqual({
      title: 'Authorization unavailable',
      status: 503,
      code: 'AUTHORIZATION_UNAVAILABLE',
      requestId: response.headers.get('X-Request-Id'),
    });
  });

  it('documents Bearer security and the forbidden response', async () => {
    const response = await app.request('/api/v1/openapi.json');
    expect(await response.json()).toMatchObject({
      paths: {
        [accessPath]: {
          get: {
            security: [{ bearerAuth: [] }],
            responses: { 403: { content: { 'application/problem+json': {} } } },
          },
        },
      },
    });
  });
});
