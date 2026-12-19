import {
  problemDetailsSchema,
  resourceSearchResponseSchema,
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

const path = '/api/v1/resources';
const subjectId = '00000000-0000-4000-8000-000000002501';
const topicId = '00000000-0000-4000-8000-000000002511';
const row = {
  id: '00000000-0000-4000-8000-000000002521',
  title: 'Đề cương Hình học',
  description: null,
  resource_type: 'document',
  file_type: 'application/pdf',
  file_size: 120000,
  created_at: '2026-12-18T01:00:00+00:00',
  total_count: 13,
  bookmarked: true,
};

describe('resource search', () => {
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
          kid: 'search-test',
          alg: 'ES256',
        },
      ],
    };
  });

  beforeEach(async () => {
    project = `https://${crypto.randomUUID()}.example.test`;
    token = await new SignJWT({ role: 'authenticated' })
      .setProtectedHeader({ alg: 'ES256', kid: 'search-test' })
      .setSubject(crypto.randomUUID())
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

  function stub(...responses: Response[]) {
    const queries: unknown[] = [];
    vi.stubGlobal(
      'fetch',
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init);
        const url = new URL(request.url);
        if (url.pathname === '/auth/v1/.well-known/jwks.json')
          return Response.json(jwks);
        expect(url.pathname).toBe('/rest/v1/rpc/search_resources');
        expect(request.method).toBe('POST');
        expect(request.headers.get('Content-Profile')).toBe('api');
        expect(request.headers.get('Authorization') === `Bearer ${token}`).toBe(
          true,
        );
        queries.push(await request.json());
        return responses.shift() ?? new Response(null, { status: 500 });
      },
    );
    return queries;
  }

  const get = (query = '', auth = true) =>
    app.request(
      `${path}${query}`,
      { headers: auth ? { Authorization: `Bearer ${token}` } : {} },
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
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(response.headers.get('Content-Type')).toContain(
      'application/problem+json',
    );
    expect(problemDetailsSchema.parse(await response.json())).toMatchObject({
      status,
      code,
      requestId: response.headers.get('X-Request-Id'),
    });
  }

  it('passes the trimmed query, filters, sort and page to the RPC and returns only library metadata', async () => {
    const queries = stub(
      Response.json([
        {
          ...row,
          storage_path: 'synthetic.pdf',
          external_url: 'https://example.test/file',
          status: 'published',
        },
      ]),
    );
    const query = new URLSearchParams({
      q: ' hình học ',
      subjectId,
      topicId,
      type: 'document',
      sort: 'title',
      savedOnly: 'true',
      page: '2',
      pageSize: '5',
    });
    const response = await get(`?${query}`);
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(queries).toEqual([
      {
        p_q: 'hình học',
        p_subject_id: subjectId,
        p_topic_id: topicId,
        p_type: 'document',
        p_sort: 'title',
        p_saved_only: true,
        p_page: 2,
        p_page_size: 5,
      },
    ]);
    const body = await response.json();
    resourceSearchResponseSchema.parse(body);
    expect(body).toEqual({
      items: [
        {
          id: row.id,
          title: row.title,
          description: null,
          resourceType: 'document',
          fileType: 'application/pdf',
          fileSize: 120000,
          createdAt: row.created_at,
          bookmarked: true,
        },
      ],
      page: 2,
      pageSize: 5,
      totalItems: 13,
      totalPages: 3,
    });
  });

  it('returns an empty first page with defaults when nothing matches', async () => {
    const queries = stub(Response.json([]));
    const response = await get('?q=%20');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      items: [],
      page: 1,
      pageSize: 20,
      totalItems: 0,
      totalPages: 0,
    });
    expect(queries).toEqual([
      // Omitted filters are left out so the RPC uses its null defaults.
      { p_page: 1, p_page_size: 20, p_saved_only: false },
    ]);
  });

  it('preserves the filtered total for an out-of-range page', async () => {
    const queries = stub(Response.json([]), Response.json([row]));
    const response = await get('?q=hinh+hoc&savedOnly=true&page=5&pageSize=5');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      items: [],
      page: 5,
      pageSize: 5,
      totalItems: 13,
      totalPages: 3,
    });
    expect(queries).toEqual([
      expect.objectContaining({
        p_q: 'hinh hoc',
        p_page: 5,
        p_page_size: 5,
        p_saved_only: true,
      }),
      expect.objectContaining({
        p_q: 'hinh hoc',
        p_page: 1,
        p_page_size: 1,
        p_saved_only: true,
      }),
    ]);
  });

  it.each([
    'subjectId=bad',
    'topicId=bad',
    'page=0',
    'pageSize=51',
    'sort=unknown',
    'type=unknown',
    'savedOnly=1',
    `q=${'x'.repeat(201)}`,
    'q=%00',
  ])('rejects %s without querying resources', async (query) => {
    const queries = stub();
    await expectProblem(await get(`?${query}`), 400, 'INVALID_RESOURCE_QUERY');
    expect(queries).toHaveLength(0);
  });

  it('requires a bearer token', async () => {
    const queries = stub();
    await expectProblem(await get('', false), 401, 'UNAUTHORIZED');
    expect(queries).toHaveLength(0);
  });

  it('returns a safe 503 when the RPC fails', async () => {
    stub(
      Response.json({ code: 'XX000', message: 'RPC failure' }, { status: 500 }),
    );
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await expectProblem(await get(), 503, 'RESOURCES_UNAVAILABLE');
  });

  it('registers the filters, bearer auth and responses in OpenAPI', async () => {
    const response = await app.request('/api/v1/openapi.json');
    expect(response.status).toBe(200);
    const spec = (await response.json()) as {
      paths: Record<
        string,
        {
          get?: {
            parameters: { name: string; schema: object }[];
            security: unknown;
            responses: object;
          };
        }
      >;
    };
    const route = spec.paths[path]?.get;
    expect(route?.parameters.map(({ name }) => name).sort()).toEqual([
      'page',
      'pageSize',
      'q',
      'savedOnly',
      'sort',
      'subjectId',
      'topicId',
      'type',
    ]);
    expect(
      route?.parameters.find(({ name }) => name === 'savedOnly')?.schema,
    ).toMatchObject({ type: 'boolean', default: false });
    expect(route?.security).toEqual([{ bearerAuth: [] }]);
    expect(Object.keys(route?.responses ?? {})).toEqual([
      '200',
      '400',
      '401',
      '503',
    ]);
  });
});
