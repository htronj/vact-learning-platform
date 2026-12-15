import {
  adminAccessResponseSchema,
  adminTopicsResponseSchema,
  problemDetailsSchema,
  topicSchema,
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
const topicsPath = '/api/v1/admin/topics';
const topicRow = {
  id: '00000000-0000-4000-8000-000000001751',
  subject_id: '00000000-0000-4000-8000-000000000103',
  parent_id: null,
  name: 'Synthetic topic',
  description: null,
  sort_order: 2,
  status: null,
};
const topicPath = `${topicsPath}/${topicRow.id}`;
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

  async function prepare(
    role: (typeof roles)[number],
    roleResult?: Response,
    topicsReply?: (request: Request) => Response | Promise<Response>,
  ) {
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
    const topicsLookup = vi.fn(async (request: Request) => {
      expect(request.headers.get('Authorization')).toBe(`Bearer ${token}`);
      expect(
        request.headers.get(
          request.method === 'GET' ? 'Accept-Profile' : 'Content-Profile',
        ),
      ).toBe('api');
      if (!topicsReply) throw new Error('Unexpected topics query');
      return topicsReply(request);
    });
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
        if (pathname === '/rest/v1/admin_topics') return topicsLookup(request);
        expect(pathname).toBe('/rest/v1/rpc/has_current_role');
        expect(request.headers.get('Authorization')).toBe(`Bearer ${token}`);
        expect(request.headers.get('Content-Profile')).toBe('api');
        expect(await request.json()).toEqual({ role_name: 'Admin' });
        return lookup();
      },
    );

    function request(
      path: string,
      method = 'GET',
      docsEnabled = true,
      body?: unknown,
    ) {
      const headers = new Headers();
      if (token) headers.set('Authorization', `Bearer ${token}`);
      if (body !== undefined) headers.set('Content-Type', 'application/json');
      return app.request(
        path,
        {
          method,
          headers,
          body: typeof body === 'string' ? body : JSON.stringify(body),
        },
        {
          API_DOCS_ENABLED: String(docsEnabled),
          SUPABASE_URL: project,
          SUPABASE_PUBLISHABLE_KEY: 'test-publishable-key',
        },
      );
    }
    return { request, lookup, topicsLookup, userId };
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

  it.each(['Guest', 'Student', 'Teacher'] as const)(
    'T017 blocks every topic route for %s before querying topics',
    async (role) => {
      const { request, topicsLookup } = await prepare(role);
      const status = role === 'Guest' ? 401 : 403;
      for (const [method, path] of [
        ['GET', topicsPath],
        ['POST', topicsPath],
        ['GET', topicPath],
        ['PATCH', topicPath],
        ['DELETE', topicPath],
      ]) {
        const response = await request(path, method);
        expect(response.status, `${method} ${path}`).toBe(status);
        expect(problemDetailsSchema.parse(await response.json())).toMatchObject(
          {
            code: status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN',
            requestId: response.headers.get('X-Request-Id'),
          },
        );
      }
      expect(topicsLookup).not.toHaveBeenCalled();
    },
  );

  it('T017 lists topics with stable sorting, filtering and pagination', async () => {
    const { request } = await prepare('Admin', undefined, (upstream) => {
      const params = new URL(upstream.url).searchParams;
      expect(params.get('order')).toBe('sort_order.asc,id.asc');
      expect(params.get('subject_id')).toBe(`eq.${topicRow.subject_id}`);
      expect(params.get('offset')).toBe('3');
      expect(params.get('limit')).toBe('3');
      return Response.json([topicRow], {
        headers: { 'Content-Range': '3-3/4' },
      });
    });

    const response = await request(
      `${topicsPath}?subjectId=${topicRow.subject_id}&page=2&pageSize=3`,
    );
    expect(response.status).toBe(200);
    expect(adminTopicsResponseSchema.parse(await response.json())).toEqual({
      items: [
        {
          id: topicRow.id,
          subjectId: topicRow.subject_id,
          parentId: null,
          name: topicRow.name,
          description: null,
          sortOrder: 2,
          status: null,
        },
      ],
      page: 2,
      pageSize: 3,
      totalItems: 4,
      totalPages: 2,
    });
  });

  it('T017 supports Admin create, read, detach and delete', async () => {
    const { request, topicsLookup } = await prepare(
      'Admin',
      undefined,
      async (upstream) => {
        const id = new URL(upstream.url).searchParams.get('id');
        switch (upstream.method) {
          case 'POST':
            expect(await upstream.json()).toEqual({
              subject_id: topicRow.subject_id,
              name: topicRow.name,
            });
            return Response.json(topicRow, { status: 201 });
          case 'GET':
            expect(id).toBe(`eq.${topicRow.id}`);
            return Response.json([topicRow]);
          case 'PATCH':
            expect(id).toBe(`eq.${topicRow.id}`);
            expect(await upstream.json()).toEqual({ parent_id: null });
            return Response.json(topicRow);
          default:
            expect(upstream.method).toBe('DELETE');
            expect(id).toBe(`eq.${topicRow.id}`);
            return Response.json({ id: topicRow.id });
        }
      },
    );

    const created = await request(topicsPath, 'POST', true, {
      subjectId: topicRow.subject_id,
      name: topicRow.name,
    });
    expect(created.status).toBe(201);
    expect(topicSchema.parse(await created.json()).id).toBe(topicRow.id);
    const read = await request(topicPath);
    expect(read.status).toBe(200);
    expect(topicSchema.parse(await read.json()).id).toBe(topicRow.id);
    const updated = await request(topicPath, 'PATCH', true, { parentId: null });
    expect(updated.status).toBe(200);
    expect(topicSchema.parse(await updated.json()).parentId).toBeNull();
    expect((await request(topicPath, 'DELETE')).status).toBe(204);
    expect(topicsLookup).toHaveBeenCalledTimes(4);
  });

  it('T017 rejects invalid requests before querying topics', async () => {
    const { request, topicsLookup } = await prepare('Admin');
    for (const response of [
      await request(`${topicsPath}?pageSize=51`),
      await request(`${topicsPath}/invalid-uuid`),
      await request(topicPath, 'PATCH', true, {}),
      await request(topicPath, 'PATCH', true, '{'),
    ]) {
      expect(response.status).toBe(400);
      expect(problemDetailsSchema.parse(await response.json()).code).toBe(
        'INVALID_TOPIC_INPUT',
      );
    }
    expect(topicsLookup).not.toHaveBeenCalled();
  });

  it.each([
    ['23503', 'Private foreign key detail', 'TOPIC_REFERENCE_CONFLICT'],
    ['23514', 'TOPIC_CYCLE', 'TOPIC_CYCLE'],
  ])(
    'T017 maps database conflict %s to Problem Details',
    async (code, message, expected) => {
      const { request } = await prepare('Admin', undefined, () =>
        Response.json({ code, message }, { status: 409 }),
      );
      const response = await request(topicPath, 'PATCH', true, {
        parentId: topicRow.id,
      });
      expect(response.status).toBe(409);
      const body = problemDetailsSchema.parse(await response.json());
      expect(body).toMatchObject({
        code: expected,
        requestId: response.headers.get('X-Request-Id'),
      });
      expect(body.title).not.toContain(message);
    },
  );

  it('T017 documents every Admin topic method and security in OpenAPI', async () => {
    const response = await app.request('/api/v1/openapi.json');
    const security = [{ bearerAuth: [] }];
    expect(await response.json()).toMatchObject({
      paths: {
        [topicsPath]: {
          get: { security, responses: { 200: {}, 403: {} } },
          post: { security, responses: { 201: {}, 403: {}, 409: {} } },
        },
        [`${topicsPath}/{id}`]: {
          get: { security, responses: { 200: {}, 404: {} } },
          patch: { security, responses: { 200: {}, 409: {} } },
          delete: { security, responses: { 204: {}, 409: {} } },
        },
      },
    });
  });
});
