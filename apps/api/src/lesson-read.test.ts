import {
  problemDetailsSchema,
  publishedLessonSchema,
  topicLessonsResponseSchema,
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

const visibleTopic = '00000000-0000-4000-8000-000000001702';
const hiddenTopic = '00000000-0000-4000-8000-000000001951';
const published = '00000000-0000-4000-8000-000000001961';
const draft = '00000000-0000-4000-8000-000000001901';

// What api.lessons returns to any signed-in role: published rows under
// visible topics only. Drafts never appear here (proved in lesson_read.test.sql).
const lessonRows = [
  {
    id: published,
    topic_id: visibleTopic,
    title: 'Published A',
    content: '# Body',
    lesson_type: 'theory',
    sort_order: 1,
  },
];

describe('T019.3 learner lesson reads', () => {
  let key: Awaited<ReturnType<typeof generateKeyPair>>;
  let jwks: { keys: unknown[] };
  let project: string;

  beforeAll(async () => {
    key = await generateKeyPair('ES256');
    jwks = {
      keys: [
        { ...(await exportJWK(key.publicKey)), kid: 'read-test', alg: 'ES256' },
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
      .setProtectedHeader({ alg: 'ES256', kid: 'read-test' })
      .setSubject(crypto.randomUUID())
      .setIssuer(`${project}/auth/v1`)
      .setAudience('authenticated')
      .setExpirationTime('2m')
      .sign(key.privateKey);

  function stub(options: { fail?: boolean } = {}) {
    const queries: URL[] = [];
    vi.stubGlobal(
      'fetch',
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init);
        const url = new URL(request.url);
        if (url.pathname === '/auth/v1/.well-known/jwks.json') {
          return Response.json(jwks);
        }
        expect(request.method).toBe('GET');
        expect(request.headers.get('Accept-Profile')).toBe('api');
        expect(request.headers.get('Authorization')).toMatch(/^Bearer /);
        queries.push(url);
        if (options.fail) {
          return Response.json(
            { code: 'XX000', message: 'boom' },
            { status: 500 },
          );
        }
        const id = url.searchParams.get('id')?.replace(/^eq\./, '');
        if (url.pathname === '/rest/v1/topics') {
          return Response.json(id === visibleTopic ? [{ id }] : []);
        }
        expect(url.pathname).toBe('/rest/v1/lessons');
        const topic = url.searchParams.get('topic_id')?.replace(/^eq\./, '');
        const rows = lessonRows.filter(
          (row) => (!id || row.id === id) && (!topic || row.topic_id === topic),
        );
        return Response.json(rows, {
          headers: { 'Content-Range': `0-${rows.length - 1}/${rows.length}` },
        });
      },
    );
    return queries;
  }

  const get = async (path: string, auth = true) =>
    app.request(
      path,
      { headers: auth ? { Authorization: `Bearer ${await sign()}` } : {} },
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
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(problemDetailsSchema.parse(await response.json())).toMatchObject({
      status,
      code,
    });
  }

  it('lists published lessons of a visible topic without status or author', async () => {
    const queries = stub();
    const response = await get(`/api/v1/topics/${visibleTopic}/lessons`);
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const body = topicLessonsResponseSchema.parse(await response.json());
    expect(body.items).toEqual([
      {
        id: published,
        topicId: visibleTopic,
        title: 'Published A',
        lessonType: 'theory',
        sortOrder: 1,
      },
    ]);
    const lessonQuery = queries.find(
      (url) => url.pathname === '/rest/v1/lessons',
    );
    expect(lessonQuery?.searchParams.get('select')).not.toMatch(
      /status|created_by|content/,
    );
    expect(lessonQuery?.searchParams.get('topic_id')).toBe(
      `eq.${visibleTopic}`,
    );
  });

  it('returns 404 for a hidden or unknown topic without listing lessons', async () => {
    const queries = stub();
    await expectProblem(
      await get(`/api/v1/topics/${hiddenTopic}/lessons`),
      404,
      'TOPIC_NOT_FOUND',
    );
    expect(queries.some((url) => url.pathname === '/rest/v1/lessons')).toBe(
      false,
    );
  });

  it('reads a published lesson with its content', async () => {
    stub();
    const response = await get(`/api/v1/lessons/${published}`);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(Object.keys(body as object).sort()).toEqual(
      ['content', 'id', 'lessonType', 'sortOrder', 'title', 'topicId'].sort(),
    );
    expect(publishedLessonSchema.parse(body).content).toBe('# Body');
  });

  it('answers 404 for a draft', async () => {
    stub();
    await expectProblem(
      await get(`/api/v1/lessons/${draft}`),
      404,
      'LESSON_NOT_FOUND',
    );
  });

  it('requires a bearer token and valid ids', async () => {
    const queries = stub();
    await expectProblem(
      await get(`/api/v1/lessons/${published}`, false),
      401,
      'UNAUTHORIZED',
    );
    await expectProblem(
      await get('/api/v1/lessons/not-a-uuid'),
      400,
      'INVALID_LESSON_REQUEST',
    );
    await expectProblem(
      await get(`/api/v1/topics/${visibleTopic}/lessons?pageSize=51`),
      400,
      'INVALID_LESSON_REQUEST',
    );
    expect(queries).toHaveLength(0);
  });

  it('returns 503 when the database fails', async () => {
    stub({ fail: true });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await expectProblem(
      await get(`/api/v1/lessons/${published}`),
      503,
      'LESSONS_UNAVAILABLE',
    );
  });

  it('documents both routes in OpenAPI', async () => {
    const response = await app.request('/api/v1/openapi.json');
    const spec = (await response.json()) as {
      paths: Record<string, Record<string, { responses: object }>>;
    };
    for (const path of [
      '/api/v1/topics/{id}/lessons',
      '/api/v1/lessons/{id}',
    ]) {
      expect(
        Object.keys(spec.paths[path]?.get?.responses ?? {}).sort(),
      ).toEqual(['200', '400', '401', '404', '503']);
    }
  });
});
