import {
  problemDetailsSchema,
  topicImportanceResponseSchema,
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

const teacherId = '00000000-0000-4000-8000-000000472002';
const topicId = '00000000-0000-4000-8000-000000472101';

describe('T047.2 PATCH /api/v1/topics/{id}/importance', () => {
  let key: Awaited<ReturnType<typeof generateKeyPair>>;
  let jwks: { keys: unknown[] };
  let project: string;

  beforeAll(async () => {
    key = await generateKeyPair('ES256');
    jwks = {
      keys: [
        {
          ...(await exportJWK(key.publicKey)),
          kid: 'test-key-importance',
          alg: 'ES256',
          use: 'sig',
        },
      ],
    };
  });

  beforeEach(() => {
    project = `https://sb-${crypto.randomUUID()}.supabase.co`;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function signToken(userId: string) {
    return new SignJWT({ sub: userId, role: 'authenticated' })
      .setProtectedHeader({ alg: 'ES256', kid: 'test-key-importance' })
      .setIssuer(`${project}/auth/v1`)
      .setAudience('authenticated')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(key.privateKey);
  }

  function mockRpc(
    allowedRole: boolean,
    handler: (bodyText: string) => Response,
  ) {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;

      if (url.endsWith('/auth/v1/.well-known/jwks.json')) {
        return Response.json(jwks);
      }
      const match = /\/rest\/v1\/rpc\/([a-z0-9_]+)$/.exec(url);
      if (match) {
        if (match[1] === 'has_current_role') {
          return Response.json(allowedRole);
        }
        if (match[1] === 'set_topic_importance') {
          const bodyText = typeof init?.body === 'string' ? init.body : '';
          return handler(bodyText);
        }
      }
      return new Response(null, { status: 404 });
    });
  }

  function callPatch(body: unknown, token?: string) {
    return app.request(
      `/api/v1/topics/${topicId}/importance`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(body),
      },
      {
        SUPABASE_URL: project,
        SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
      },
    );
  }

  it('saves boundary importance scores (0 and 100) for authorized Teacher/Admin', async () => {
    const token = await signToken(teacherId);
    mockRpc(true, (bodyText) => {
      const parsed = JSON.parse(bodyText) as {
        p_topic_id: string;
        p_importance_score: number;
      };
      return Response.json({
        topic_id: parsed.p_topic_id,
        importance_score: parsed.p_importance_score,
      });
    });

    for (const score of [0, 100]) {
      const res = await callPatch({ importanceScore: score }, token);
      expect(res.status).toBe(200);
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      expect(topicImportanceResponseSchema.parse(await res.json())).toEqual({
        topicId,
        importanceScore: score,
      });
    }
  });

  it('rejects out-of-range scores with 400 application/problem+json', async () => {
    const token = await signToken(teacherId);
    mockRpc(true, () => Response.json({}));

    for (const bad of [-1, 101]) {
      const res = await callPatch({ importanceScore: bad }, token);
      expect(res.status).toBe(400);
      expect(res.headers.get('Content-Type')).toContain(
        'application/problem+json',
      );
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      expect(problemDetailsSchema.parse(await res.json()).code).toBe(
        'INVALID_TOPIC_IMPORTANCE',
      );
    }
  });

  it('rejects Student with 403 and unauthenticated callers with 401', async () => {
    const unauth = await callPatch({ importanceScore: 50 });
    expect(unauth.status).toBe(401);

    const token = await signToken(teacherId);
    mockRpc(false, () => Response.json({}));
    const forbidden = await callPatch({ importanceScore: 50 }, token);
    expect(forbidden.status).toBe(403);
  });

  it('maps P0002 to 404, rejects extra body fields with 400, and fails closed with 503 on malformed payload', async () => {
    const token = await signToken(teacherId);
    mockRpc(true, () => Response.json({}));
    const extra = await callPatch(
      { importanceScore: 50, unexpected: true },
      token,
    );
    expect(extra.status).toBe(400);

    vi.restoreAllMocks();
    mockRpc(true, () =>
      Response.json(
        { code: 'P0002', message: 'topic not found' },
        { status: 404 },
      ),
    );
    const missing = await callPatch({ importanceScore: 50 }, token);
    expect(missing.status).toBe(404);
    expect(missing.headers.get('Cache-Control')).toBe('no-store');

    vi.restoreAllMocks();
    mockRpc(true, () =>
      Response.json({ topic_id: topicId, importance_score: 120 }),
    );
    const badRpc = await callPatch({ importanceScore: 50 }, token);
    expect(badRpc.status).toBe(503);
    expect(badRpc.headers.get('Cache-Control')).toBe('no-store');
  });

  it('documents PATCH /api/v1/topics/{id}/importance in OpenAPI', async () => {
    const res = await app.request('/api/v1/openapi.json');
    expect(res.status).toBe(200);
    const doc = (await res.json()) as {
      paths: Record<string, { patch?: unknown }>;
    };
    expect(doc.paths['/api/v1/topics/{id}/importance']?.patch).toBeDefined();
  });
});
