import {
  maxResourceFileSize,
  problemDetailsSchema,
  resourceCheckResponseSchema,
  resourceFileRejectedProblemSchema,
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

type Role = 'Student' | 'Teacher' | 'Admin';

const teacher = '00000000-0000-4000-8000-000000000003';
const anotherTeacher = '00000000-0000-4000-8000-000000002201';
const resourceId = '6f2b1c3e-1a2b-4c3d-8e9f-0a1b2c3d4e5f';
const objectKey = `${resourceId}.pdf`;
const pdf = [
  '%PDF-1.4',
  '1 0 obj',
  '<< /Type /Catalog /Pages 2 0 R >>',
  'endobj',
  '2 0 obj',
  '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  'endobj',
  '3 0 obj',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 72 72] /Resources << >> >>',
  'endobj',
  'xref',
  '0 4',
  '0000000000 65535 f\r',
  '0000000009 00000 n\r',
  '0000000058 00000 n\r',
  '0000000115 00000 n\r',
  'trailer',
  '<< /Size 4 /Root 1 0 R >>',
  'startxref',
  '201',
  '%%EOF',
  '',
].join('\n');
const png = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
const route = '/api/v1/admin/resources/{id}/confirm';
const publishableKey = 'test-publishable-key';
const secretKey = 'sb_secret_test_fixture';

describe('T020.4 resource confirmation', () => {
  let key: Awaited<ReturnType<typeof generateKeyPair>>;
  let jwks: { keys: unknown[] };
  let project: string;

  beforeAll(async () => {
    key = await generateKeyPair('ES256');
    jwks = {
      keys: [
        {
          ...(await exportJWK(key.publicKey)),
          kid: 'check-test',
          alg: 'ES256',
        },
      ],
    };
  });

  beforeEach(() => {
    project = `https://${crypto.randomUUID()}.example.test`;
    vi.spyOn(console, 'info').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function setup(
    options: {
      role?: Role;
      userId?: string | null;
      pending?: boolean;
      download?: () => Response;
      copyFails?: boolean;
      finishFails?: boolean;
      missingSecret?: boolean;
    } = {},
  ) {
    const { role = 'Teacher', userId = teacher, pending = true } = options;
    const token = userId
      ? await new SignJWT({ role: 'authenticated' })
          .setProtectedHeader({ alg: 'ES256', kid: 'check-test' })
          .setSubject(userId)
          .setIssuer(`${project}/auth/v1`)
          .setAudience('authenticated')
          .setExpirationTime('2m')
          .sign(key.privateKey)
      : null;
    const calls: string[] = [];
    const privilegedCalls: string[] = [];
    const finishes: unknown[] = [];
    const copies: { mime: string; body: string }[] = [];

    vi.stubGlobal(
      'fetch',
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init);
        const { origin, pathname } = new URL(request.url);
        expect(origin).toBe(project);
        if (pathname === '/auth/v1/.well-known/jwks.json')
          return Response.json(jwks);

        const callerRpc =
          pathname === '/rest/v1/rpc/has_current_role' ||
          pathname === '/rest/v1/rpc/get_pending_resource_upload';
        if (callerRpc) {
          expect(request.headers.get('apikey')).toBe(publishableKey);
          expect(request.headers.get('Authorization')).toBe(`Bearer ${token}`);
        } else {
          privilegedCalls.push(pathname);
          expect(request.headers.get('apikey')).toBe(secretKey);
          expect(request.headers.get('Authorization')).not.toBe(
            `Bearer ${token}`,
          );
          expect(request.redirect).toBe('manual');
        }
        if (pathname === '/rest/v1/rpc/has_current_role') {
          const { role_name } = (await request.json()) as { role_name: string };
          return Response.json(role_name === role);
        }
        if (pathname === '/rest/v1/rpc/get_pending_resource_upload') {
          calls.push('lookup');
          expect(request.headers.get('Content-Profile')).toBe('api');
          expect(await request.json()).toEqual({ p_resource_id: resourceId });
          return Response.json(
            pending && userId === teacher
              ? [{ object_key: objectKey, file_type: 'application/pdf' }]
              : [],
          );
        }
        if (
          pathname === `/storage/v1/object/temporary-uploads/${objectKey}` &&
          request.method === 'GET'
        ) {
          calls.push('download');
          return (
            options.download?.() ??
            new Response(pdf, {
              headers: { 'Content-Type': 'application/pdf' },
            })
          );
        }
        if (
          pathname === `/storage/v1/object/documents/${objectKey}` &&
          request.method === 'POST'
        ) {
          calls.push('copy');
          expect(request.headers.get('x-upsert')).toBe('false');
          const file = (await request.formData()).get('');
          if (!(file instanceof Blob)) throw new Error('Missing file upload');
          copies.push({ mime: file.type, body: await file.text() });
          if (options.copyFails)
            return Response.json({ statusCode: '500' }, { status: 500 });
          return Response.json({ Key: `documents/${objectKey}` });
        }
        if (
          pathname === '/storage/v1/object/temporary-uploads' &&
          request.method === 'DELETE'
        ) {
          calls.push('delete');
          expect(await request.json()).toEqual({ prefixes: [objectKey] });
          return Response.json([{ name: objectKey }]);
        }
        if (
          pathname === '/storage/v1/object/documents' &&
          request.method === 'DELETE'
        ) {
          calls.push('undo-copy');
          expect(await request.json()).toEqual({ prefixes: [objectKey] });
          return Response.json([{ name: objectKey }]);
        }
        if (pathname === '/rest/v1/rpc/finish_resource_upload') {
          calls.push('finish');
          expect(request.headers.get('Content-Profile')).toBe('api');
          finishes.push(await request.json());
          if (options.finishFails)
            return Response.json({ code: '08006' }, { status: 503 });
          return new Response(null, { status: 204 });
        }
        throw new Error(`Unexpected ${request.method} ${pathname}`);
      },
    );

    return {
      calls,
      copies,
      finishes,
      privilegedCalls,
      confirm: (id = resourceId) =>
        app.request(
          route.replace('{id}', id),
          {
            method: 'POST',
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          },
          {
            SUPABASE_URL: project,
            SUPABASE_PUBLISHABLE_KEY: publishableKey,
            SUPABASE_SECRET_KEY: options.missingSecret ? undefined : secretKey,
          },
        ),
    };
  }

  async function expectProblem(
    response: Response,
    status: number,
    code: string,
  ) {
    expect(response.status).toBe(status);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(response.headers.get('Content-Type')).toContain(
      'application/problem+json',
    );
    const body: unknown = await response.json();
    expect(problemDetailsSchema.parse(body)).toMatchObject({
      status,
      code,
      requestId: response.headers.get('X-Request-Id'),
    });
    return body;
  }

  it.each(['Teacher', 'Admin'] as const)(
    'accepts a valid PDF from its uploader (%s)',
    async (role) => {
      const { confirm, calls, copies, finishes } = await setup({ role });
      const response = await confirm();
      expect(response.status).toBe(200);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(resourceCheckResponseSchema.parse(await response.json())).toEqual({
        id: resourceId,
        status: 'ready',
        fileType: 'application/pdf',
        fileSize: pdf.length,
      });
      expect(calls).toEqual(['lookup', 'download', 'copy', 'finish', 'delete']);
      expect(copies).toEqual([{ mime: 'application/pdf', body: pdf }]);
      expect(finishes).toEqual([
        {
          p_resource_id: resourceId,
          p_uploaded_by: teacher,
          p_accepted: true,
          p_file_type: 'application/pdf',
          p_file_size: pdf.length,
        },
      ]);
    },
  );

  it.each([
    {
      label: 'an executable renamed .pdf',
      body: 'MZ',
      mime: 'application/pdf',
      reason: 'signature',
    },
    {
      label: 'PNG bytes under a .pdf key',
      body: png,
      mime: 'application/pdf',
      reason: 'signature',
    },
    {
      label: 'PDF served with the wrong MIME',
      body: pdf,
      mime: 'image/png',
      reason: 'mime',
    },
    {
      label: 'an empty file',
      body: '',
      mime: 'application/pdf',
      reason: 'empty',
    },
  ])(
    'rejects $label and deletes the temp copy',
    async ({ body, mime, reason }) => {
      const { confirm, calls, finishes } = await setup({
        download: () =>
          new Response(body, { headers: { 'Content-Type': mime } }),
      });
      const problem = await expectProblem(
        await confirm(),
        422,
        'RESOURCE_FILE_REJECTED',
      );
      expect(resourceFileRejectedProblemSchema.parse(problem).reason).toBe(
        reason,
      );
      expect(calls).toEqual(['lookup', 'download', 'finish', 'delete']);
      expect(finishes).toEqual([
        {
          p_resource_id: resourceId,
          p_uploaded_by: teacher,
          p_accepted: false,
        },
      ]);
    },
  );

  it('rejects oversize bytes even without a Content-Length', async () => {
    const { confirm, calls, finishes } = await setup({
      download: () => {
        const chunk = new Uint8Array(1024 * 1024);
        chunk.set(new TextEncoder().encode(pdf));
        let sent = 0;
        return new Response(
          new ReadableStream({
            pull(controller) {
              if (sent > maxResourceFileSize) return controller.close();
              controller.enqueue(chunk);
              sent += chunk.length;
            },
          }),
          { headers: { 'Content-Type': 'application/pdf' } },
        );
      },
    });
    const problem = await expectProblem(
      await confirm(),
      422,
      'RESOURCE_FILE_REJECTED',
    );
    expect(resourceFileRejectedProblemSchema.parse(problem).reason).toBe(
      'size',
    );
    expect(calls).toEqual(['lookup', 'download', 'finish', 'delete']);
    expect(finishes).toEqual([
      { p_resource_id: resourceId, p_uploaded_by: teacher, p_accepted: false },
    ]);
  });

  it.each([400, 404])(
    'returns 409 for a missing Storage object (HTTP %s)',
    async (status) => {
      const { confirm, calls } = await setup({
        download: () =>
          Response.json(
            { statusCode: '404', error: 'Object not found' },
            { status },
          ),
      });
      await expectProblem(await confirm(), 409, 'RESOURCE_FILE_MISSING');
      expect(calls).toEqual(['lookup', 'download']);
    },
  );

  it('leaves the temporary object alone when the documents copy fails', async () => {
    const { confirm, calls } = await setup({ copyFails: true });
    await expectProblem(await confirm(), 503, 'RESOURCES_UNAVAILABLE');
    expect(calls).toEqual(['lookup', 'download', 'copy']);
  });

  it('undoes its copy and keeps the source when recording the result fails', async () => {
    const { confirm, calls } = await setup({ finishFails: true });
    const response = await confirm();
    await expectProblem(response, 503, 'RESOURCES_UNAVAILABLE');
    // The temporary object survives, so the uploader can retry the check.
    expect(calls).toEqual([
      'lookup',
      'download',
      'copy',
      'finish',
      'undo-copy',
    ]);
  });

  it('never exposes the secret key in a response or a log line', async () => {
    const { confirm } = await setup({ finishFails: true });
    const response = await confirm();
    const text = await response.text();
    expect(text).not.toContain(secretKey);
    response.headers.forEach((value, name) => {
      expect(`${name}: ${value}`).not.toContain(secretKey);
    });
    const logged = JSON.stringify([
      vi.mocked(console.error).mock.calls,
      vi.mocked(console.info).mock.calls,
    ]);
    expect(logged).not.toContain(secretKey);
  });

  it('refuses to follow a redirect while holding the secret key', async () => {
    const { confirm, calls } = await setup({
      download: () =>
        new Response(null, {
          status: 302,
          headers: { Location: 'https://elsewhere.example.test/' },
        }),
    });
    await expectProblem(await confirm(), 503, 'RESOURCES_UNAVAILABLE');
    expect(calls).toEqual(['lookup', 'download']);
  });

  it('returns 404 to a teacher who does not own the resource', async () => {
    const { confirm, calls, privilegedCalls } = await setup({
      userId: anotherTeacher,
    });
    await expectProblem(await confirm(), 404, 'RESOURCE_NOT_FOUND');
    expect(calls).toEqual(['lookup']);
    expect(privilegedCalls).toEqual([]);
  });

  it('returns 404 when the resource is no longer pending', async () => {
    const { confirm, calls } = await setup({ pending: false });
    await expectProblem(await confirm(), 404, 'RESOURCE_NOT_FOUND');
    expect(calls).toEqual(['lookup']);
  });

  it('returns 503 without privileged calls when the secret is missing', async () => {
    const { confirm, calls, privilegedCalls } = await setup({
      missingSecret: true,
    });
    await expectProblem(await confirm(), 503, 'RESOURCES_UNAVAILABLE');
    expect(calls).toEqual(['lookup']);
    expect(privilegedCalls).toEqual([]);
  });

  it('returns 403 to a student without reading resources or Storage', async () => {
    const { confirm, calls } = await setup({ role: 'Student' });
    await expectProblem(await confirm(), 403, 'FORBIDDEN');
    expect(calls).toEqual([]);
  });

  it('returns 401 when the bearer token is missing', async () => {
    const { confirm, calls } = await setup({ userId: null });
    const response = await confirm();
    expect(response.status).toBe(401);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(calls).toEqual([]);
  });

  it('rejects a malformed id', async () => {
    const { confirm, calls } = await setup();
    await expectProblem(await confirm('bad-id'), 400, 'INVALID_RESOURCE_INPUT');
    expect(calls).toEqual([]);
  });

  it('describes confirmation and its rejection contract in OpenAPI', async () => {
    const response = await app.request('/api/v1/openapi.json');
    expect(response.status).toBe(200);
    expect(await response.json()).toHaveProperty(
      [
        'paths',
        route,
        'post',
        'responses',
        '422',
        'content',
        'application/problem+json',
        'schema',
        'properties',
        'reason',
      ],
      {
        type: 'string',
        enum: ['signature', 'mime', 'size', 'empty'],
      },
    );
  });
});
