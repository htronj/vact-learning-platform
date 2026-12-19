import {
  lessonProgressResponseSchema,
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

const lessonId = '00000000-0000-4000-8000-000000002311';
const otherLearner = '00000000-0000-4000-8000-000000002302';
const input = { progressPercent: 40.25, completed: false };
const updatedAt = '2026-12-19T10:00:00+00:00';
const databaseDetail = 'Internal database diagnostic';

describe('T022.2 learner lesson progress', () => {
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
          kid: 'progress-test',
          alg: 'ES256',
        },
      ],
    };
  });

  beforeEach(async () => {
    project = `https://${crypto.randomUUID()}.example.test`;
    token = await new SignJWT({ role: 'authenticated' })
      .setProtectedHeader({ alg: 'ES256', kid: 'progress-test' })
      .setSubject('00000000-0000-4000-8000-000000002301')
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

  function stubRpc(errorCode?: string) {
    const rpc = vi.fn(async (request: Request) => {
      expect(new URL(request.url).pathname).toBe(
        '/rest/v1/rpc/set_lesson_progress',
      );
      expect(request.method).toBe('POST');
      expect(request.headers.get('Content-Profile')).toBe('api');
      expect(request.headers.get('Authorization')).toBe(`Bearer ${token}`);
      expect(await request.json()).toEqual({
        p_lesson_id: lessonId,
        p_progress_percent: input.progressPercent,
        p_completed: input.completed,
      });

      if (errorCode) {
        return Response.json(
          { code: errorCode, message: databaseDetail, details: databaseDetail },
          { status: errorCode === 'P0002' ? 400 : 500 },
        );
      }
      return Response.json([
        {
          lesson_id: lessonId,
          status: 'in_progress',
          progress_percent: input.progressPercent,
          completed_at: null,
          updated_at: updatedAt,
        },
      ]);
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
        return rpc(request);
      },
    );
    return rpc;
  }

  function put(body = JSON.stringify(input), id = lessonId, auth = true) {
    return app.request(
      `/api/v1/lessons/${id}/progress`,
      {
        method: 'PUT',
        body,
        headers: {
          'Content-Type': 'application/json',
          ...(auth ? { Authorization: `Bearer ${token}` } : {}),
        },
      },
      {
        SUPABASE_URL: project,
        SUPABASE_PUBLISHABLE_KEY: 'test-publishable-key',
      },
    );
  }

  async function expectProblem(
    response: Response,
    status: number,
    code: string,
  ) {
    expect(response.status).toBe(status);
    expect(response.headers.get('Content-Type')).toMatch(
      /^application\/problem\+json/,
    );
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const body = await response.text();
    expect(body).not.toContain(databaseDetail);
    const problem = problemDetailsSchema.parse(JSON.parse(body));
    expect(problem).toMatchObject({
      status,
      code,
      requestId: response.headers.get('X-Request-Id'),
    });
    return problem;
  }

  it('uses the caller token and returns only camelCase progress fields', async () => {
    const rpc = stubRpc();
    const response = await put();
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const body: unknown = await response.json();
    expect(body).toEqual({
      lessonId,
      status: 'in_progress',
      progressPercent: input.progressPercent,
      completedAt: null,
      updatedAt,
    });
    expect(lessonProgressResponseSchema.safeParse(body).success).toBe(true);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a forged userId', JSON.stringify({ ...input, userId: otherLearner })],
    ['progress above 100', JSON.stringify({ ...input, progressPercent: 120 })],
    [
      'too many decimal places',
      JSON.stringify({ ...input, progressPercent: 0.001 }),
    ],
    ['malformed JSON', '{'],
  ])('rejects %s before calling the RPC', async (_case, body) => {
    const rpc = stubRpc();
    await expectProblem(await put(body), 400, 'INVALID_LESSON_REQUEST');
    expect(rpc).not.toHaveBeenCalled();
  });

  it('rejects a bad lesson UUID before calling the RPC', async () => {
    const rpc = stubRpc();
    await expectProblem(
      await put(undefined, 'not-a-uuid'),
      400,
      'INVALID_LESSON_REQUEST',
    );
    expect(rpc).not.toHaveBeenCalled();
  });

  it('requires a bearer token', async () => {
    const rpc = stubRpc();
    await expectProblem(
      await put(undefined, undefined, false),
      401,
      'UNAUTHORIZED',
    );
    expect(rpc).not.toHaveBeenCalled();
  });

  it('maps P0002 to LESSON_NOT_FOUND', async () => {
    const rpc = stubRpc('P0002');
    await expectProblem(await put(), 404, 'LESSON_NOT_FOUND');
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('maps other RPC errors to a safe 503', async () => {
    const rpc = stubRpc('XX000');
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { requestId } = await expectProblem(
      await put(),
      503,
      'LESSONS_UNAVAILABLE',
    );
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledExactlyOnceWith('Lesson request failed', {
      code: 'LESSONS_UNAVAILABLE',
      requestId,
    });
  });

  it('documents the bearer-secured PUT route and strict request in OpenAPI', async () => {
    const response = await app.request('/api/v1/openapi.json');
    expect(response.status).toBe(200);
    const spec = (await response.json()) as {
      paths: Record<string, Record<string, { responses: object }>>;
    };
    const route = spec.paths['/api/v1/lessons/{id}/progress']?.put;
    expect(Object.keys(route?.responses ?? {}).sort()).toEqual([
      '200',
      '400',
      '401',
      '404',
      '503',
    ]);
    expect(route).toMatchObject({
      security: [{ bearerAuth: [] }],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              additionalProperties: false,
              required: ['progressPercent', 'completed'],
            },
          },
        },
      },
    });
  });
});
