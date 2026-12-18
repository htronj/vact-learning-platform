import {
  problemDetailsSchema,
  subjectTopicsResponseSchema,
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

const subject = '00000000-0000-4000-8000-000000000103';
const otherSubject = '00000000-0000-4000-8000-000000000199';

describe('T019.4 subject topics for the lesson editor', () => {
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

  function stub(options: { fail?: boolean; rows?: number } = {}) {
    const queries: URL[] = [];
    vi.stubGlobal(
      'fetch',
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init);
        const url = new URL(request.url);
        if (url.pathname === '/auth/v1/.well-known/jwks.json') {
          return Response.json(jwks);
        }
        expect(request.headers.get('Accept-Profile')).toBe('api');
        queries.push(url);
        if (options.fail) {
          return Response.json({ code: 'XX000' }, { status: 500 });
        }
        if (url.pathname === '/rest/v1/subjects') {
          const id = url.searchParams.get('id')?.replace(/^eq\./, '');
          return Response.json(id === subject ? [{ id }] : []);
        }
        expect(url.pathname).toBe('/rest/v1/topics');
        const rows = Array.from({ length: options.rows ?? 2 }, (_, index) => ({
          id: `00000000-0000-4000-8000-${String(1701 + index).padStart(12, '0')}`,
          name: `Topic ${index}`,
          parent_id:
            index === 0 ? null : '00000000-0000-4000-8000-000000001701',
          sort_order: index + 1,
        }));
        return Response.json(rows);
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

  it('lists visible topics of a subject as a flat tree', async () => {
    const queries = stub();
    const response = await get(`/api/v1/subjects/${subject}/topics`);
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const body = subjectTopicsResponseSchema.parse(await response.json());
    expect(body.items[1]).toEqual({
      id: '00000000-0000-4000-8000-000000001702',
      name: 'Topic 1',
      parentId: '00000000-0000-4000-8000-000000001701',
      sortOrder: 2,
    });
    const topics = queries.find((url) => url.pathname === '/rest/v1/topics');
    expect(topics?.searchParams.get('subject_id')).toBe(`eq.${subject}`);
  });

  it('answers 404 for an unknown subject, 401 without a token, 400 for a bad id', async () => {
    stub();
    await expectProblem(
      await get(`/api/v1/subjects/${otherSubject}/topics`),
      404,
      'SUBJECT_NOT_FOUND',
    );
    await expectProblem(
      await get(`/api/v1/subjects/${subject}/topics`, false),
      401,
      'UNAUTHORIZED',
    );
    await expectProblem(
      await get('/api/v1/subjects/x/topics'),
      400,
      'INVALID_SUBJECT_ID',
    );
  });

  it('fails instead of returning a truncated tree, and on database errors', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    stub({ rows: 1000 });
    await expectProblem(
      await get(`/api/v1/subjects/${subject}/topics`),
      503,
      'TOPICS_UNAVAILABLE',
    );
    stub({ fail: true });
    await expectProblem(
      await get(`/api/v1/subjects/${subject}/topics`),
      503,
      'TOPICS_UNAVAILABLE',
    );
  });
});
