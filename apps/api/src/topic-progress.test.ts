import { topicProgressSchema } from '@vact/contracts';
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

const topicId = '00000000-0000-4000-8000-000000001702';
const lessonId = '00000000-0000-4000-8000-000000002411';
const completedAt = '2026-12-19T10:00:00+00:00';
const diagnostic = 'Internal database diagnostic';

describe('T022.3 topic progress', () => {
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
          kid: 'topic-progress-test',
          alg: 'ES256',
        },
      ],
    };
  });

  beforeEach(async () => {
    project = `https://${crypto.randomUUID()}.example.test`;
    token = await new SignJWT({ role: 'authenticated' })
      .setProtectedHeader({ alg: 'ES256', kid: 'topic-progress-test' })
      .setSubject('00000000-0000-4000-8000-000000002401')
      .setIssuer(`${project}/auth/v1`)
      .setAudience('authenticated')
      .setExpirationTime('2m')
      .sign(key.privateKey);
    vi.spyOn(console, 'info').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function stub({ count = 3, visible = true, fail = false } = {}) {
    const dataRequests = vi.fn((request: Request) => {
      expect(request.headers.get('Accept-Profile')).toBe('api');
      expect(request.headers.get('Authorization')).toBe(`Bearer ${token}`);
      const url = new URL(request.url);
      if (url.pathname === '/rest/v1/topics') {
        expect(url.searchParams.get('id')).toBe(`eq.${topicId}`);
        return Response.json(visible ? [{ id: topicId }] : []);
      }
      expect(url.searchParams.get('topic_id')).toBe(`eq.${topicId}`);
      if (url.pathname === '/rest/v1/lessons') {
        expect(request.method).toBe('HEAD');
        expect(request.headers.get('Prefer')).toContain('count=exact');
        return new Response(null, {
          headers: { 'Content-Range': `*/${count}` },
        });
      }
      expect(url.pathname).toBe('/rest/v1/lesson_progress');
      expect(request.method).toBe('GET');
      if (fail) {
        return Response.json(
          { code: 'XX000', message: diagnostic },
          { status: 500 },
        );
      }
      return Response.json(
        count === 0
          ? []
          : [
              {
                lesson_id: lessonId,
                status: 'completed',
                progress_percent: 100,
                completed_at: completedAt,
              },
            ],
      );
    });
    vi.stubGlobal(
      'fetch',
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init);
        if (
          new URL(request.url).pathname === '/auth/v1/.well-known/jwks.json'
        ) {
          return Response.json(jwks);
        }
        return dataRequests(request);
      },
    );
    return dataRequests;
  }

  const get = (id = topicId, auth = true) =>
    app.request(
      `/api/v1/topics/${id}/progress`,
      { headers: auth ? { Authorization: `Bearer ${token}` } : undefined },
      {
        SUPABASE_URL: project,
        SUPABASE_PUBLISHABLE_KEY: 'test-publishable-key',
      },
    );

  it('counts visible lessons, rounds 1/3 to 33 and returns only saved rows', async () => {
    const queries = stub();
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const body: unknown = await response.json();
    expect(topicProgressSchema.parse(body)).toEqual(body);
    expect(body).toEqual({
      topicId,
      lessonCount: 3,
      completedCount: 1,
      percent: 33,
      lessons: [
        { lessonId, status: 'completed', progressPercent: 100, completedAt },
      ],
    });
    expect(queries).toHaveBeenCalledTimes(3);
  });

  it('returns zero percent for a visible topic with no published lessons', async () => {
    stub({ count: 0 });
    const response = await get();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      topicId,
      lessonCount: 0,
      completedCount: 0,
      percent: 0,
      lessons: [],
    });
  });

  it('returns 404 for a topic that is absent from the caller view', async () => {
    const queries = stub({ visible: false });
    const response = await get();
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ code: 'TOPIC_NOT_FOUND' });
    expect(queries).toHaveBeenCalledTimes(1);
  });

  it.each([
    [topicId, false, 401, 'UNAUTHORIZED'],
    ['invalid-uuid', true, 400, 'INVALID_LESSON_REQUEST'],
  ])(
    'rejects %s (authenticated: %s) before any Data API read',
    async (id, auth, status, code) => {
      const queries = stub();
      const response = await get(id, auth);
      expect(response.status).toBe(status);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(await response.json()).toMatchObject({ code });
      expect(queries).not.toHaveBeenCalled();
    },
  );

  it('returns a safe 503 and logs only the code and request ID', async () => {
    stub({ fail: true });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const response = await get();
    const requestId = response.headers.get('X-Request-Id');
    expect(response.status).toBe(503);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const body = await response.text();
    expect(body).not.toContain(diagnostic);
    expect(JSON.parse(body)).toMatchObject({
      code: 'LESSONS_UNAVAILABLE',
      requestId,
    });
    expect(log).toHaveBeenCalledExactlyOnceWith('Lesson request failed', {
      code: 'LESSONS_UNAVAILABLE',
      requestId,
    });
  });

  it('registers the authenticated GET and response schema in OpenAPI', async () => {
    const response = await app.request('/api/v1/openapi.json');
    expect(response.status).toBe(200);
    const spec = (await response.json()) as { paths: Record<string, unknown> };
    expect(spec.paths['/api/v1/topics/{id}/progress']).toMatchObject({
      get: {
        security: [{ bearerAuth: [] }],
        responses: {
          200: {
            content: {
              'application/json': {
                schema: {
                  required: [
                    'topicId',
                    'lessonCount',
                    'completedCount',
                    'percent',
                    'lessons',
                  ],
                },
              },
            },
          },
          400: {},
          401: {},
          404: {},
          503: {},
        },
      },
    });
  });
});
