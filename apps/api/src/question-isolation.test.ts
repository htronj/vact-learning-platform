import { problemDetailsSchema } from '@vact/contracts';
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

const subjectId = '00000000-0000-4000-8000-000000001700';
const teacherQuestionId = '00000000-0000-4000-8000-000000002301';
const studentId = '00000000-0000-4000-8000-000000000001';

const forbiddenAnswerFields = [
  'correct_option_id',
  'correctOptionId',
  'correct_option_index',
  'correctOptionIndex',
  'scoring_rule_version',
  'scoringRuleVersion',
  'rubric',
] as const;

const validPayload = {
  subjectId,
  content: 'Tính $2 + 2$.',
  options: ['$2$', '$3$', '$4$', '$5$'],
  correctOptionIndex: 3,
  difficulty: 'easy' as const,
  explanation: 'Ta có $2 + 2 = 4$.',
  hint: 'Cộng trực tiếp.',
  estimatedSeconds: 45,
};

function expectNoAnswerLeak(rawBody: string, context: string) {
  for (const field of forbiddenAnswerFields) {
    expect(rawBody, `${context} must not expose ${field}`).not.toContain(field);
  }
}

describe('T023.5 Question Bank Student isolation (API)', () => {
  let key: Awaited<ReturnType<typeof generateKeyPair>>;
  let jwks: { keys: unknown[] };
  let project: string;

  beforeAll(async () => {
    key = await generateKeyPair('ES256');
    jwks = {
      keys: [
        {
          ...(await exportJWK(key.publicKey)),
          kid: 'test-key-isolation',
          alg: 'ES256',
          use: 'sig',
        },
      ],
    };
  });

  beforeEach(() => {
    project = `https://iso-${crypto.randomUUID()}.supabase.co`;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function signToken(userId: string, expiresIn: string) {
    return new SignJWT({ sub: userId, role: 'authenticated' })
      .setProtectedHeader({ alg: 'ES256', kid: 'test-key-isolation' })
      .setIssuer(`${project}/auth/v1`)
      .setAudience('authenticated')
      .setIssuedAt()
      .setExpirationTime(expiresIn)
      .sign(key.privateKey);
  }

  function mockStudentSupabase(restCalls: string[]) {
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
      if (url.includes('/rest/v1/')) {
        restCalls.push(url);
      }
      if (url.includes('/rest/v1/rpc/has_current_role')) {
        const parsed = JSON.parse(String(init?.body ?? '{}')) as {
          role_name?: string;
        };
        return Response.json(parsed.role_name === 'Student');
      }
      if (
        url.includes('/rest/v1/rpc/save_question_draft') ||
        url.includes('/rest/v1/rpc/list_authoring_questions') ||
        url.includes('/rest/v1/rpc/create_question_version') ||
        url.includes('/rest/v1/rpc/list_question_versions')
      ) {
        return Response.json(
          { message: 'should never be called' },
          { status: 500 },
        );
      }
      return Response.json({ message: 'unexpected' }, { status: 500 });
    });
  }

  function env() {
    return {
      SUPABASE_URL: project,
      SUPABASE_PUBLISHABLE_KEY: 'publishable-test-key',
    };
  }

  it('blocks Student from all authoring question endpoints without invoking question RPCs or leaking answer fields', async () => {
    const restCalls: string[] = [];
    mockStudentSupabase(restCalls);
    const token = await signToken(studentId, '10m');

    const requests: Array<{ label: string; path: string; init: RequestInit }> =
      [
        {
          label: 'GET /api/v1/admin/questions',
          path: '/api/v1/admin/questions',
          init: { headers: { Authorization: `Bearer ${token}` } },
        },
        {
          label: 'POST /api/v1/admin/questions',
          path: '/api/v1/admin/questions',
          init: {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(validPayload),
          },
        },
        {
          label: 'PUT /api/v1/admin/questions/:id',
          path: `/api/v1/admin/questions/${teacherQuestionId}`,
          init: {
            method: 'PUT',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(validPayload),
          },
        },
        {
          label: 'GET /api/v1/admin/questions/:id/versions',
          path: `/api/v1/admin/questions/${teacherQuestionId}/versions`,
          init: { headers: { Authorization: `Bearer ${token}` } },
        },
        {
          label: 'POST /api/v1/admin/questions/:id/versions',
          path: `/api/v1/admin/questions/${teacherQuestionId}/versions`,
          init: {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
          },
        },
      ];

    for (const req of requests) {
      const res = await app.request(req.path, req.init, env());
      expect(res.status, req.label).toBe(403);
      expect(res.headers.get('content-type'), req.label).toContain(
        'application/problem+json',
      );
      expect(res.headers.get('cache-control'), req.label).toBe('no-store');
      const raw = await res.text();
      expectNoAnswerLeak(raw, req.label);
      expect(problemDetailsSchema.parse(JSON.parse(raw)).status).toBe(403);
    }

    const nonRoleCalls = restCalls.filter(
      (url) => !url.includes('/rest/v1/rpc/has_current_role'),
    );
    expect(nonRoleCalls).toEqual([]);
  });

  it('rejects unauthenticated and expired JWT callers with 401 without calling any REST/RPC endpoints', async () => {
    const restCalls: string[] = [];
    mockStudentSupabase(restCalls);
    const expiredToken = await signToken(studentId, '-60s');

    const targets: Array<{
      label: string;
      path: string;
      method: string;
      body?: string;
    }> = [
      { label: 'GET list', path: '/api/v1/admin/questions', method: 'GET' },
      {
        label: 'POST create',
        path: '/api/v1/admin/questions',
        method: 'POST',
        body: JSON.stringify(validPayload),
      },
      {
        label: 'PUT update',
        path: `/api/v1/admin/questions/${teacherQuestionId}`,
        method: 'PUT',
        body: JSON.stringify(validPayload),
      },
      {
        label: 'GET versions',
        path: `/api/v1/admin/questions/${teacherQuestionId}/versions`,
        method: 'GET',
      },
      {
        label: 'POST version',
        path: `/api/v1/admin/questions/${teacherQuestionId}/versions`,
        method: 'POST',
      },
    ];

    for (const authHeader of [undefined, `Bearer ${expiredToken}`]) {
      for (const target of targets) {
        const headers: Record<string, string> = {};
        if (authHeader) headers.Authorization = authHeader;
        if (target.body) headers['Content-Type'] = 'application/json';

        const res = await app.request(
          target.path,
          { method: target.method, headers, body: target.body },
          env(),
        );
        const context = `${target.label} (${authHeader ? 'expired' : 'anonymous'})`;
        expect(res.status, context).toBe(401);
        expect(res.headers.get('content-type'), context).toContain(
          'application/problem+json',
        );
        expect(res.headers.get('cache-control'), context).toBe('no-store');
        const raw = await res.text();
        expectNoAnswerLeak(raw, context);
        expect(problemDetailsSchema.parse(JSON.parse(raw)).status).toBe(401);
      }
    }

    expect(restCalls).toEqual([]);
  });

  it('keeps non-admin OpenAPI routes and component schemas free of answer key and rubric fields', async () => {
    const res = await app.request('/api/v1/openapi.json', {}, env());
    expect(res.status).toBe(200);
    const doc = (await res.json()) as {
      paths?: Record<string, Record<string, unknown>>;
      components?: { schemas?: Record<string, unknown> };
    };
    const paths = doc.paths ?? {};
    const nonAdminEntries = Object.entries(paths).filter(
      ([path]) =>
        !path.startsWith('/api/v1/admin/') &&
        // Release-policy-gated Review Mode (T039.2) and Mistakes detail (T053.1)
        // document optional feedback fields that are physically omitted until
        // finalization, score_release_at, and feedback_release_at.
        path !== '/api/v1/attempts/{attemptId}/review' &&
        path !== '/api/v1/mistakes/{questionId}',
    );

    expect(nonAdminEntries.length).toBeGreaterThan(0);

    for (const [path, operations] of nonAdminEntries) {
      expectNoAnswerLeak(JSON.stringify(operations), `OpenAPI ${path}`);
    }
    if (doc.components?.schemas) {
      expectNoAnswerLeak(
        JSON.stringify(doc.components.schemas),
        'OpenAPI components.schemas',
      );
    }
  });
});
