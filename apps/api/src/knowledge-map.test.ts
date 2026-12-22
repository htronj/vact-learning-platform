import {
  knowledgeMapResponseSchema,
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

const mathSubjectId = '00000000-0000-4000-8000-000000000103';
const missingSubjectId = '00000000-0000-4000-8000-000000000199';
const topicOxy = '00000000-0000-4000-8000-000000001701';
const topicLine = '00000000-0000-4000-8000-000000001702';
const topicCircle = '00000000-0000-4000-8000-000000001703';
const topicLog = '00000000-0000-4000-8000-000000001704';
const hiddenTopic = '00000000-0000-4000-8000-000000001799';

const lesson1 = '00000000-0000-4000-8000-000000007801';
const lesson2 = '00000000-0000-4000-8000-000000007802';
const lesson3 = '00000000-0000-4000-8000-000000007803';

const studentA = '00000000-0000-4000-8000-000000000001';
const studentB = '00000000-0000-4000-8000-000000000002';
const diagnostic = 'Internal database diagnostic';

describe('T078.3 knowledge map API', () => {
  let key: Awaited<ReturnType<typeof generateKeyPair>>;
  let jwks: { keys: unknown[] };
  let project: string;

  beforeAll(async () => {
    key = await generateKeyPair('ES256');
    jwks = {
      keys: [
        {
          ...(await exportJWK(key.publicKey)),
          kid: 'knowledge-map-test',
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

  const sign = (sub: string) =>
    new SignJWT({ role: 'authenticated' })
      .setProtectedHeader({ alg: 'ES256', kid: 'knowledge-map-test' })
      .setSubject(sub)
      .setIssuer(`${project}/auth/v1`)
      .setAudience('authenticated')
      .setExpirationTime('2m')
      .sign(key.privateKey);

  function stub(options: {
    topics?: Array<{
      id: string;
      name: string;
      parent_id: string | null;
      description: string | null;
      sort_order: number;
    }>;
    edges?: Array<{ prerequisite_topic_id: string; topic_id: string }>;
    lessons?: Array<{ id: string; topic_id: string }>;
    progressByToken?: Record<
      string,
      Array<{ lesson_id: string; topic_id: string; status: string }>
    >;
    truncatedPath?: string;
    failPath?: string;
  } = {}) {
    const seenAuth: Array<{ pathname: string; authorization: string | null }> =
      [];
    const countedJson = (rows: unknown[], pathname: string) => {
      const total =
        options.truncatedPath === pathname ? rows.length + 1 : rows.length;
      const range =
        rows.length > 0 ? `0-${rows.length - 1}/${total}` : `*/${total}`;
      return Response.json(rows, {
        headers: { 'Content-Range': range },
      });
    };

    vi.stubGlobal(
      'fetch',
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init);
        const url = new URL(request.url);
        if (url.pathname === '/auth/v1/.well-known/jwks.json') {
          return Response.json(jwks);
        }
        expect(request.headers.get('Accept-Profile')).toBe('api');
        const auth = request.headers.get('Authorization');
        seenAuth.push({ pathname: url.pathname, authorization: auth });

        if (options.failPath && url.pathname === options.failPath) {
          return Response.json(
            { code: 'XX000', message: diagnostic },
            { status: 500 },
          );
        }

        if (url.pathname === '/rest/v1/subjects') {
          const id = url.searchParams.get('id')?.replace(/^eq\./, '');
          return Response.json(
            id === mathSubjectId
              ? [{ id: mathSubjectId, name: 'Toán học', code: 'math' }]
              : [],
          );
        }

        if (url.pathname === '/rest/v1/topics') {
          expect(url.searchParams.get('subject_id')).toBe(
            `eq.${mathSubjectId}`,
          );
          return countedJson(
            options.topics ?? [
              {
                id: topicOxy,
                name: 'Hình học tọa độ Oxy',
                parent_id: null,
                description: 'Nền tảng tọa độ mặt phẳng',
                sort_order: 1,
              },
              {
                id: topicLine,
                name: 'Phương trình đường thẳng',
                parent_id: topicOxy,
                description: null,
                sort_order: 1,
              },
              {
                id: topicCircle,
                name: 'Phương trình đường tròn',
                parent_id: topicOxy,
                description: null,
                sort_order: 2,
              },
              {
                id: topicLog,
                name: 'Mũ – logarit',
                parent_id: null,
                description: null,
                sort_order: 2,
              },
            ],
            url.pathname,
          );
        }

        if (url.pathname === '/rest/v1/topic_prerequisites') {
          expect(url.searchParams.get('subject_id')).toBe(
            `eq.${mathSubjectId}`,
          );
          expect(url.searchParams.get('prerequisite_subject_id')).toBe(
            `eq.${mathSubjectId}`,
          );
          return countedJson(
            options.edges ?? [
              { prerequisite_topic_id: topicOxy, topic_id: topicLine },
              { prerequisite_topic_id: topicOxy, topic_id: topicCircle },
              { prerequisite_topic_id: topicLine, topic_id: topicCircle },
              // Out-of-view edge must be stripped as defense in depth.
              { prerequisite_topic_id: hiddenTopic, topic_id: topicLine },
            ],
            url.pathname,
          );
        }

        if (url.pathname === '/rest/v1/lessons') {
          return countedJson(
            options.lessons ?? [
              { id: lesson1, topic_id: topicOxy },
              { id: lesson2, topic_id: topicOxy },
              { id: lesson3, topic_id: topicLine },
            ],
            url.pathname,
          );
        }

        if (url.pathname === '/rest/v1/lesson_progress') {
          const bearer = auth?.replace(/^Bearer /, '') ?? '';
          const rows = options.progressByToken?.[bearer] ?? [];
          return countedJson(rows, url.pathname);
        }

        throw new Error(`Unexpected request to ${url.pathname}`);
      },
    );

    return seenAuth;
  }

  const get = (id: string, token?: string) =>
    app.request(
      `/api/v1/subjects/${id}/knowledge-map`,
      { headers: token ? { Authorization: `Bearer ${token}` } : {} },
      {
        SUPABASE_URL: project,
        SUPABASE_PUBLISHABLE_KEY: 'test-publishable-key',
      },
    );

  it('returns nodes, multi-branch edges, and isolates progress per caller token', async () => {
    const tokenA = await sign(studentA);
    const tokenB = await sign(studentB);
    const seenAuth = stub({
      progressByToken: {
        [tokenA]: [
          { lesson_id: lesson1, topic_id: topicOxy, status: 'completed' },
          { lesson_id: lesson2, topic_id: topicOxy, status: 'in_progress' },
          { lesson_id: lesson3, topic_id: topicLine, status: 'completed' },
        ],
        [tokenB]: [],
      },
    });

    const resA = await get(mathSubjectId, tokenA);
    expect(resA.status).toBe(200);
    expect(resA.headers.get('Cache-Control')).toBe('no-store');
    const bodyA = knowledgeMapResponseSchema.parse(await resA.json());
    expect(bodyA).toEqual({
      subject: { id: mathSubjectId, name: 'Toán học', code: 'math' },
      nodes: [
        {
          id: topicOxy,
          name: 'Hình học tọa độ Oxy',
          parentId: null,
          description: 'Nền tảng tọa độ mặt phẳng',
          sortOrder: 1,
          lessonCount: 2,
          completedCount: 1,
          percent: 50,
        },
        {
          id: topicLine,
          name: 'Phương trình đường thẳng',
          parentId: topicOxy,
          description: null,
          sortOrder: 1,
          lessonCount: 1,
          completedCount: 1,
          percent: 100,
        },
        {
          id: topicCircle,
          name: 'Phương trình đường tròn',
          parentId: topicOxy,
          description: null,
          sortOrder: 2,
          lessonCount: 0,
          completedCount: 0,
          percent: 0,
        },
        {
          id: topicLog,
          name: 'Mũ – logarit',
          parentId: null,
          description: null,
          sortOrder: 2,
          lessonCount: 0,
          completedCount: 0,
          percent: 0,
        },
      ],
      edges: [
        { prerequisiteTopicId: topicOxy, topicId: topicLine },
        { prerequisiteTopicId: topicOxy, topicId: topicCircle },
        { prerequisiteTopicId: topicLine, topicId: topicCircle },
      ],
    });

    const resB = await get(mathSubjectId, tokenB);
    expect(resB.status).toBe(200);
    const bodyB = knowledgeMapResponseSchema.parse(await resB.json());
    expect(bodyB.edges).toEqual(bodyA.edges);
    expect(bodyB.nodes.map((node) => node.percent)).toEqual([0, 0, 0, 0]);
    expect(bodyB.nodes.map((node) => node.completedCount)).toEqual([0, 0, 0, 0]);

    const progressCalls = seenAuth.filter(
      (entry) => entry.pathname === '/rest/v1/lesson_progress',
    );
    expect(progressCalls).toEqual([
      { pathname: '/rest/v1/lesson_progress', authorization: `Bearer ${tokenA}` },
      { pathname: '/rest/v1/lesson_progress', authorization: `Bearer ${tokenB}` },
    ]);
  });

  it('handles subjects with no edges and subjects with no topics', async () => {
    const token = await sign(studentA);
    stub({
      topics: [
        {
          id: topicLog,
          name: 'Mũ – logarit',
          parent_id: null,
          description: null,
          sort_order: 1,
        },
      ],
      edges: [],
      lessons: [],
    });

    const isolated = await get(mathSubjectId, token);
    expect(isolated.status).toBe(200);
    expect(knowledgeMapResponseSchema.parse(await isolated.json())).toEqual({
      subject: { id: mathSubjectId, name: 'Toán học', code: 'math' },
      nodes: [
        {
          id: topicLog,
          name: 'Mũ – logarit',
          parentId: null,
          description: null,
          sortOrder: 1,
          lessonCount: 0,
          completedCount: 0,
          percent: 0,
        },
      ],
      edges: [],
    });

    const calls = stub({ topics: [], edges: [] });
    const empty = await get(mathSubjectId, token);
    expect(empty.status).toBe(200);
    expect(knowledgeMapResponseSchema.parse(await empty.json())).toEqual({
      subject: { id: mathSubjectId, name: 'Toán học', code: 'math' },
      nodes: [],
      edges: [],
    });
    expect(
      calls.some((c) => c.pathname === '/rest/v1/lesson_progress'),
    ).toBe(false);
  });

  it('rejects unauthenticated, invalid subject id, and missing subject', async () => {
    const token = await sign(studentA);
    const seenAuth = stub();

    const unauth = await get(mathSubjectId);
    expect(unauth.status).toBe(401);
    expect(unauth.headers.get('Content-Type')).toContain(
      'application/problem+json',
    );
    expect(unauth.headers.get('Cache-Control')).toBe('no-store');
    expect(problemDetailsSchema.parse(await unauth.json())).toMatchObject({
      code: 'UNAUTHORIZED',
    });

    const invalid = await get('not-a-uuid', token);
    expect(invalid.status).toBe(400);
    expect(invalid.headers.get('Content-Type')).toContain(
      'application/problem+json',
    );
    expect(invalid.headers.get('Cache-Control')).toBe('no-store');
    expect(problemDetailsSchema.parse(await invalid.json())).toMatchObject({
      code: 'INVALID_SUBJECT_ID',
    });
    expect(seenAuth).toHaveLength(0);

    const missing = await get(missingSubjectId, token);
    expect(missing.status).toBe(404);
    expect(missing.headers.get('Content-Type')).toContain(
      'application/problem+json',
    );
    expect(missing.headers.get('Cache-Control')).toBe('no-store');
    expect(problemDetailsSchema.parse(await missing.json())).toMatchObject({
      code: 'SUBJECT_NOT_FOUND',
    });
  });

  it('returns 503 when PostgREST truncates edges or lessons below exact count', async () => {
    const token = await sign(studentA);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    stub({ truncatedPath: '/rest/v1/topic_prerequisites' });

    const response = await get(mathSubjectId, token);
    expect(response.status).toBe(503);
    expect(response.headers.get('Content-Type')).toContain(
      'application/problem+json',
    );
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(problemDetailsSchema.parse(await response.json())).toMatchObject({
      code: 'KNOWLEDGE_MAP_UNAVAILABLE',
    });
  });

  it('returns a safe 503 on database error and logs only code and requestId', async () => {
    const token = await sign(studentA);
    stub({ failPath: '/rest/v1/topic_prerequisites' });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});

    const response = await get(mathSubjectId, token);
    const requestId = response.headers.get('X-Request-Id');
    expect(response.status).toBe(503);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const text = await response.text();
    expect(text).not.toContain(diagnostic);
    expect(problemDetailsSchema.parse(JSON.parse(text))).toMatchObject({
      code: 'KNOWLEDGE_MAP_UNAVAILABLE',
      requestId,
    });
    expect(log).toHaveBeenCalledExactlyOnceWith('Knowledge map lookup failed', {
      code: 'KNOWLEDGE_MAP_UNAVAILABLE',
      requestId,
    });
  });

  it('registers GET /api/v1/subjects/{id}/knowledge-map in OpenAPI', async () => {
    const response = await app.request('/api/v1/openapi.json');
    expect(response.status).toBe(200);
    const spec = (await response.json()) as { paths: Record<string, unknown> };
    expect(spec.paths['/api/v1/subjects/{id}/knowledge-map']).toMatchObject({
      get: {
        security: [{ bearerAuth: [] }],
        responses: {
          200: {
            content: {
              'application/json': {
                schema: {
                  required: ['subject', 'nodes', 'edges'],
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
