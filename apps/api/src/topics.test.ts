import {
  problemDetailsSchema,
  topicDetailResponseSchema,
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
import { buildBreadcrumb } from './modules/curriculum/read-topic-detail';

const subjectId = '00000000-0000-4000-8000-000000000103';
const root = '00000000-0000-4000-8000-000000001701';
const branch = '00000000-0000-4000-8000-000000001702';
const leaf = '00000000-0000-4000-8000-000000001709';
const sibling = '00000000-0000-4000-8000-000000001703';

const row = (id: string, parentId: string | null, name: string, order = 1) => ({
  id,
  subject_id: subjectId,
  subject_code: 'math',
  parent_id: parentId,
  name,
  description: null,
  sort_order: order,
});

// Three-level tree: root > branch > leaf, plus a second child under root.
const tree = [
  row(root, null, 'Hình học tọa độ Oxy'),
  row(sibling, root, 'Phương trình đường tròn', 2),
  row(branch, root, 'Phương trình đường thẳng', 1),
  row(leaf, branch, 'Khoảng cách', 1),
];

describe('T018.2 GET /api/v1/topics/{id}', () => {
  let key: Awaited<ReturnType<typeof generateKeyPair>>;
  let jwks: { keys: unknown[] };
  let project: string;

  beforeAll(async () => {
    key = await generateKeyPair('ES256');
    jwks = {
      keys: [
        {
          ...(await exportJWK(key.publicKey)),
          kid: 'topics-test',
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

  const sign = () =>
    new SignJWT({ role: 'authenticated' })
      .setProtectedHeader({ alg: 'ES256', kid: 'topics-test' })
      .setSubject(crypto.randomUUID())
      .setIssuer(`${project}/auth/v1`)
      .setAudience('authenticated')
      .setExpirationTime('2m')
      .sign(key.privateKey);

  // Visible rows stand in for what RLS lets the caller read through api.topics.
  function stubTopics(visible: unknown[] | (() => Response)) {
    const queries: URL[] = [];
    vi.stubGlobal(
      'fetch',
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init);
        const url = new URL(request.url);
        if (url.pathname === '/auth/v1/.well-known/jwks.json') {
          return Response.json(jwks);
        }
        expect(url.pathname).toBe('/rest/v1/topics');
        expect(request.headers.get('Accept-Profile')).toBe('api');
        expect(request.headers.get('Authorization')).toMatch(/^Bearer /);
        queries.push(url);
        if (typeof visible === 'function') return visible();
        const id = url.searchParams.get('id')?.replace(/^eq\./, '');
        const subject = url.searchParams
          .get('subject_id')
          ?.replace(/^eq\./, '');
        const rows = (visible as ReturnType<typeof row>[]).filter((item) =>
          id ? item.id === id : item.subject_id === subject,
        );
        return Response.json(rows);
      },
    );
    return queries;
  }

  const request = async (path: string, authorization?: string) =>
    app.request(
      path,
      { headers: authorization ? { Authorization: authorization } : undefined },
      {
        SUPABASE_URL: project,
        SUPABASE_PUBLISHABLE_KEY: 'test-publishable-key',
      },
    );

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
  }

  it('returns a leaf topic with its root-first breadcrumb in a 3-level tree', async () => {
    const queries = stubTopics(tree);
    const response = await request(
      `/api/v1/topics/${leaf}`,
      `Bearer ${await sign()}`,
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const body = topicDetailResponseSchema
      .strict()
      .parse(await response.json());
    expect(body.topic).toMatchObject({
      id: leaf,
      subjectCode: 'math',
      parentId: branch,
    });
    expect(body.breadcrumb.map((item) => item.id)).toEqual([root, branch]);
    expect(body.children).toEqual([]);
    expect(queries).toHaveLength(2);
  });

  it('returns ordered children for the root topic', async () => {
    stubTopics(tree);
    const response = await request(
      `/api/v1/topics/${root}`,
      `Bearer ${await sign()}`,
    );
    const body = topicDetailResponseSchema.parse(await response.json());
    expect(body.breadcrumb).toEqual([]);
    expect(body.children.map((item) => item.id)).toEqual([branch, sibling]);
  });

  it('returns 404 for a missing or hidden topic', async () => {
    stubTopics(tree);
    const missing = await request(
      '/api/v1/topics/00000000-0000-4000-8000-000000009999',
      `Bearer ${await sign()}`,
    );
    await expectProblem(missing, 404, 'TOPIC_NOT_FOUND');
  });

  it('returns 404 when an ancestor is not visible to the caller', async () => {
    stubTopics(tree.filter((item) => item.id !== branch));
    const response = await request(
      `/api/v1/topics/${leaf}`,
      `Bearer ${await sign()}`,
    );
    await expectProblem(response, 404, 'TOPIC_NOT_FOUND');
  });

  it('rejects a malformed id with 400', async () => {
    stubTopics(tree);
    const response = await request(
      '/api/v1/topics/not-a-uuid',
      `Bearer ${await sign()}`,
    );
    await expectProblem(response, 400, 'INVALID_TOPIC_ID');
  });

  it('rejects a request without a token with 401 before querying topics', async () => {
    const queries = stubTopics(tree);
    const response = await request(`/api/v1/topics/${leaf}`);
    await expectProblem(response, 401, 'UNAUTHORIZED');
    expect(queries).toHaveLength(0);
  });

  it('returns 503 when Supabase fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    stubTopics(() => Response.json({ message: 'db error' }, { status: 500 }));
    const response = await request(
      `/api/v1/topics/${leaf}`,
      `Bearer ${await sign()}`,
    );
    await expectProblem(response, 503, 'TOPICS_UNAVAILABLE');
  });

  it('documents the route in OpenAPI', async () => {
    const response = await app.request('/api/v1/openapi.json');
    const document = (await response.json()) as {
      paths: Record<
        string,
        { get?: { security?: unknown; responses: object } }
      >;
    };
    const operation = document.paths['/api/v1/topics/{id}']?.get;
    expect(operation?.security).toEqual([{ bearerAuth: [] }]);
    expect(Object.keys(operation?.responses ?? {})).toEqual([
      '200',
      '400',
      '401',
      '404',
      '503',
    ]);
  });
});

describe('buildBreadcrumb', () => {
  const rows = tree.map(({ id, parent_id, name, sort_order }) => ({
    id,
    parent_id,
    name,
    sort_order,
  }));

  it('walks to the root', () => {
    expect(buildBreadcrumb(branch, rows)?.map((item) => item.id)).toEqual([
      root,
      branch,
    ]);
  });

  it('returns null on a missing ancestor or a cycle', () => {
    expect(
      buildBreadcrumb('00000000-0000-4000-8000-000000009999', rows),
    ).toBeNull();
    const cyclic = [
      { id: root, parent_id: branch, name: 'A', sort_order: 1 },
      { id: branch, parent_id: root, name: 'B', sort_order: 1 },
    ];
    expect(buildBreadcrumb(root, cyclic)).toBeNull();
  });
});
