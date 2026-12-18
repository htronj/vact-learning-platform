import {
  authoringLessonsResponseSchema,
  lessonSchema,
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

type Role = 'Student' | 'Teacher' | 'Admin';
type Row = {
  id: string;
  topic_id: string;
  title: string;
  content: string | null;
  lesson_type: string | null;
  sort_order: number;
  status: 'draft' | 'published';
  created_by: string;
  created_at: string;
  updated_at: string;
};

const topicId = '00000000-0000-4000-8000-000000001702';
const missingTopic = '00000000-0000-4000-8000-0000000019ff';
const teacherA = '00000000-0000-4000-8000-000000000003';
const teacherB = '00000000-0000-4000-8000-000000001921';
const lessonsPath = '/api/v1/admin/lessons';
const stamp = '2026-12-17T07:00:00+00:00';

const lesson = (
  id: string,
  createdBy: string,
  status: Row['status'] = 'draft',
): Row => ({
  id,
  topic_id: topicId,
  title: `Lesson ${id.slice(-4)}`,
  content: 'Original body',
  lesson_type: null,
  sort_order: 1,
  status,
  created_by: createdBy,
  created_at: stamp,
  updated_at: stamp,
});

const ownDraft = '00000000-0000-4000-8000-000000001901';
const ownPublished = '00000000-0000-4000-8000-000000001902';
const otherDraft = '00000000-0000-4000-8000-000000001903';

describe('T019.2 lesson authoring API', () => {
  let key: Awaited<ReturnType<typeof generateKeyPair>>;
  let jwks: { keys: unknown[] };
  let project: string;
  let rows: Row[];

  beforeAll(async () => {
    key = await generateKeyPair('ES256');
    jwks = {
      keys: [
        {
          ...(await exportJWK(key.publicKey)),
          kid: 'lessons-test',
          alg: 'ES256',
        },
      ],
    };
  });

  beforeEach(() => {
    project = `https://${crypto.randomUUID()}.example.test`;
    rows = [
      lesson(ownDraft, teacherA),
      lesson(ownPublished, teacherA, 'published'),
      lesson(otherDraft, teacherB),
    ];
    vi.spyOn(console, 'info').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const sign = (userId: string) =>
    new SignJWT({ role: 'authenticated' })
      .setProtectedHeader({ alg: 'ES256', kid: 'lessons-test' })
      .setSubject(userId)
      .setIssuer(`${project}/auth/v1`)
      .setAudience('authenticated')
      .setExpirationTime('2m')
      .sign(key.privateKey);

  const eq = (url: URL, name: string) =>
    url.searchParams.get(name)?.replace(/^eq\./, '');

  /**
   * A small PostgREST stand-in: the role RPC answers for `role`, and
   * api.authoring_lessons applies the same visibility as the RLS policies
   * (own lessons for a Teacher, all for an Admin, drafts-only delete).
   */
  function stubSupabase(
    userId: string,
    role: Role,
    options: {
      failLessons?: boolean;
      writeError?: { code: string; message: string };
      pastEnd?: boolean;
      reorderError?: { code: string; message: string };
    } = {},
  ) {
    const lessonCalls: Request[] = [];
    const reorderCalls: unknown[] = [];
    const roleChecks: string[] = [];
    vi.stubGlobal(
      'fetch',
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init);
        const url = new URL(request.url);
        if (url.pathname === '/auth/v1/.well-known/jwks.json') {
          return Response.json(jwks);
        }
        if (url.pathname === '/rest/v1/rpc/has_current_role') {
          const { role_name: asked } = (await request.json()) as {
            role_name: string;
          };
          roleChecks.push(asked);
          return Response.json(asked === role);
        }
        if (url.pathname === '/rest/v1/rpc/reorder_lessons') {
          reorderCalls.push(await request.json());
          return options.reorderError
            ? Response.json(options.reorderError, { status: 400 })
            : new Response(null, { status: 204 });
        }
        expect(url.pathname).toBe('/rest/v1/authoring_lessons');
        expect(request.headers.get('Authorization')).toMatch(/^Bearer /);
        lessonCalls.push(request.clone());
        if (options.writeError && request.method !== 'GET') {
          return Response.json(options.writeError, { status: 403 });
        }
        if (options.pastEnd) {
          if (request.method === 'GET') {
            return Response.json(
              { code: 'PGRST103', message: 'Requested range not satisfiable' },
              { status: 416 },
            );
          }
          return new Response(null, {
            status: 200,
            headers: { 'Content-Range': '*/3' },
          });
        }
        if (options.failLessons) {
          return Response.json(
            { code: 'XX000', message: 'boom' },
            { status: 500 },
          );
        }
        const visible = rows.filter(
          (row) =>
            role === 'Admin' ||
            (role === 'Teacher' && row.created_by === userId),
        );
        const id = eq(url, 'id');
        const matched = visible.filter((row) => !id || row.id === id);
        const single = (data: Row[]) =>
          request.headers.get('Accept')?.includes('vnd.pgrst.object')
            ? data.length === 1
              ? Response.json(data[0])
              : Response.json(
                  { code: 'PGRST116', message: 'no rows' },
                  { status: 406 },
                )
            : Response.json(data, {
                headers: {
                  'Content-Range': `0-${data.length - 1}/${data.length}`,
                },
              });

        switch (request.method) {
          case 'GET':
            return single(
              matched.filter((row) => {
                const topic = eq(url, 'topic_id');
                return !topic || row.topic_id === topic;
              }),
            );
          case 'POST': {
            const body = (await request.json()) as Partial<Row>;
            if (role === 'Student') {
              return Response.json(
                { code: '42501', message: 'rls' },
                { status: 403 },
              );
            }
            if (body.topic_id === missingTopic) {
              return Response.json(
                {
                  code: '23503',
                  message:
                    'violates foreign key constraint "lessons_topic_id_fkey"',
                },
                { status: 409 },
              );
            }
            const created: Row = {
              ...lesson(crypto.randomUUID(), userId),
              ...body,
              status: 'draft',
              created_by: userId,
            };
            rows.push(created);
            return single([created]);
          }
          case 'PATCH': {
            const body = (await request.json()) as Partial<Row>;
            for (const row of matched) Object.assign(row, body);
            return single(matched);
          }
          case 'DELETE': {
            const removable = matched.filter((row) => row.status === 'draft');
            rows = rows.filter((row) => !removable.includes(row));
            return single(removable);
          }
          default:
            throw new Error(`Unexpected ${request.method}`);
        }
      },
    );
    return { lessonCalls, roleChecks, reorderCalls };
  }

  async function call(
    method: string,
    path: string,
    userId?: string,
    body?: unknown,
  ) {
    const headers = new Headers();
    if (userId) headers.set('Authorization', `Bearer ${await sign(userId)}`);
    if (body !== undefined) headers.set('Content-Type', 'application/json');
    return app.request(
      path,
      {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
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
    expect(response.headers.get('Content-Type')).toContain(
      'application/problem+json',
    );
    expect(problemDetailsSchema.parse(await response.json())).toMatchObject({
      status,
      code,
    });
  }

  const draftInput = { topicId, title: 'New lesson', content: 'Body' };

  it('rejects a student with 403 on every endpoint and changes nothing', async () => {
    const student = crypto.randomUUID();
    const { lessonCalls, reorderCalls } = stubSupabase(student, 'Student');
    const before = structuredClone(rows);
    const item = `${lessonsPath}/${ownDraft}`;
    const published = `${lessonsPath}/${ownPublished}`;
    for (const [method, path, body] of [
      ['GET', lessonsPath],
      ['GET', item],
      ['POST', lessonsPath, draftInput],
      ['PUT', item, { ...draftInput, title: 'Student edit' }],
      ['PUT', published, { ...draftInput, content: 'Student edit' }],
      ['DELETE', item],
      ['POST', `${item}/publish`],
      ['POST', `${published}/unpublish`],
      [
        'PUT',
        `/api/v1/admin/topics/${topicId}/lesson-order`,
        { lessonIds: [ownPublished, ownDraft] },
      ],
    ] as const) {
      await expectProblem(
        await call(method, path, student, body),
        403,
        'FORBIDDEN',
      );
    }
    expect(lessonCalls).toHaveLength(0);
    expect(reorderCalls).toHaveLength(0);
    expect(rows).toEqual(before);
  });

  it('requires a bearer token', async () => {
    const { lessonCalls } = stubSupabase(teacherA, 'Teacher');
    await expectProblem(await call('GET', lessonsPath), 401, 'UNAUTHORIZED');
    expect(lessonCalls).toHaveLength(0);
  });

  it('lets a teacher list, create, edit and delete their own drafts', async () => {
    stubSupabase(teacherA, 'Teacher');

    const list = await call(
      'GET',
      `${lessonsPath}?topicId=${topicId}`,
      teacherA,
    );
    expect(list.status).toBe(200);
    expect(list.headers.get('Cache-Control')).toBe('no-store');
    const page = authoringLessonsResponseSchema.parse(await list.json());
    expect(page.items.map((item) => item.id)).toEqual([ownDraft, ownPublished]);
    expect(page.totalItems).toBe(2);

    const created = await call('POST', lessonsPath, teacherA, draftInput);
    expect(created.status).toBe(201);
    const body = lessonSchema.parse(await created.json());
    expect(body).toMatchObject({
      title: 'New lesson',
      status: 'draft',
      createdBy: teacherA,
    });

    const edited = await call('PUT', `${lessonsPath}/${ownDraft}`, teacherA, {
      topicId,
      title: 'Edited title',
    });
    expect(edited.status).toBe(200);
    expect(lessonSchema.parse(await edited.json())).toMatchObject({
      title: 'Edited title',
      content: null,
    });

    expect(
      (await call('DELETE', `${lessonsPath}/${ownDraft}`, teacherA)).status,
    ).toBe(204);
    expect(rows.some((row) => row.id === ownDraft)).toBe(false);
  });

  it('sends only editable columns to the database', async () => {
    const { lessonCalls } = stubSupabase(teacherA, 'Teacher');
    await call('POST', lessonsPath, teacherA, draftInput);
    await call('PUT', `${lessonsPath}/${ownDraft}`, teacherA, draftInput);
    const bodies = await Promise.all(
      lessonCalls.map((request) => request.json() as Promise<object>),
    );
    for (const sent of bodies) {
      expect(Object.keys(sent).sort()).toEqual(
        ['content', 'lesson_type', 'sort_order', 'title', 'topic_id'].sort(),
      );
    }
  });

  it('rejects author, status and unknown fields in the body', async () => {
    const { lessonCalls } = stubSupabase(teacherA, 'Teacher');
    for (const extra of [
      { createdBy: teacherB },
      { status: 'published' },
      { created_by: teacherB },
    ]) {
      await expectProblem(
        await call('POST', lessonsPath, teacherA, { ...draftInput, ...extra }),
        400,
        'INVALID_LESSON_INPUT',
      );
    }
    await expectProblem(
      await call('POST', lessonsPath, teacherA, { ...draftInput, title: '  ' }),
      400,
      'INVALID_LESSON_INPUT',
    );
    await expectProblem(
      await call('PUT', `${lessonsPath}/not-a-uuid`, teacherA, draftInput),
      400,
      'INVALID_LESSON_INPUT',
    );
    expect(lessonCalls).toHaveLength(0);
  });

  it("returns 404 for another teacher's lesson and leaves it unchanged", async () => {
    stubSupabase(teacherA, 'Teacher');
    const item = `${lessonsPath}/${otherDraft}`;
    await expectProblem(
      await call('GET', item, teacherA),
      404,
      'LESSON_NOT_FOUND',
    );
    await expectProblem(
      await call('PUT', item, teacherA, { ...draftInput, title: 'Hijacked' }),
      404,
      'LESSON_NOT_FOUND',
    );
    await expectProblem(
      await call('DELETE', item, teacherA),
      404,
      'LESSON_NOT_FOUND',
    );
    expect(rows.find((row) => row.id === otherDraft)).toMatchObject({
      title: `Lesson ${otherDraft.slice(-4)}`,
      content: 'Original body',
    });
  });

  it('refuses to delete a published lesson', async () => {
    stubSupabase(teacherA, 'Teacher');
    await expectProblem(
      await call('DELETE', `${lessonsPath}/${ownPublished}`, teacherA),
      409,
      'LESSON_PUBLISHED',
    );
    expect(rows.some((row) => row.id === ownPublished)).toBe(true);
  });

  it('maps a missing topic to 409', async () => {
    stubSupabase(teacherA, 'Teacher');
    await expectProblem(
      await call('POST', lessonsPath, teacherA, {
        ...draftInput,
        topicId: missingTopic,
      }),
      409,
      'LESSON_TOPIC_CONFLICT',
    );
  });

  it('answers a hidden topic like a missing one', async () => {
    stubSupabase(teacherA, 'Teacher', {
      writeError: {
        code: '42501',
        message: 'new row violates row-level security policy',
      },
    });
    await expectProblem(
      await call('POST', lessonsPath, teacherA, draftInput),
      409,
      'LESSON_TOPIC_CONFLICT',
    );
  });

  it('does not blame the topic for other foreign key failures', async () => {
    stubSupabase(teacherA, 'Teacher', {
      writeError: {
        code: '23503',
        message: 'violates foreign key constraint "lessons_created_by_fkey"',
      },
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await expectProblem(
      await call('POST', lessonsPath, teacherA, draftInput),
      503,
      'LESSONS_UNAVAILABLE',
    );
  });

  it('returns an empty page past the last page', async () => {
    stubSupabase(teacherA, 'Teacher', { pastEnd: true });
    const response = await call('GET', `${lessonsPath}?page=9`, teacherA);
    expect(response.status).toBe(200);
    expect(authoringLessonsResponseSchema.parse(await response.json())).toEqual(
      {
        items: [],
        page: 9,
        pageSize: 20,
        totalItems: 3,
        totalPages: 1,
      },
    );
  });

  it('rejects NUL characters as bad input', async () => {
    const { lessonCalls } = stubSupabase(teacherA, 'Teacher');
    await expectProblem(
      await call('POST', lessonsPath, teacherA, {
        ...draftInput,
        content: 'a\u0000b',
      }),
      400,
      'INVALID_LESSON_INPUT',
    );
    expect(lessonCalls).toHaveLength(0);
  });

  it('lets an admin manage every lesson', async () => {
    const admin = crypto.randomUUID();
    const { roleChecks } = stubSupabase(admin, 'Admin');
    const list = await call('GET', lessonsPath, admin);
    expect(list.status).toBe(200);
    expect(
      authoringLessonsResponseSchema.parse(await list.json()).totalItems,
    ).toBe(3);
    expect(roleChecks).toEqual(['Teacher', 'Admin']);
    const edited = await call('PUT', `${lessonsPath}/${otherDraft}`, admin, {
      ...draftInput,
      title: 'Admin edit',
    });
    expect(edited.status).toBe(200);
  });

  it('lets the author publish and unpublish, idempotently', async () => {
    const { lessonCalls } = stubSupabase(teacherA, 'Teacher');
    for (let round = 0; round < 2; round += 1) {
      const published = await call(
        'POST',
        `${lessonsPath}/${ownDraft}/publish`,
        teacherA,
      );
      expect(published.status).toBe(200);
      expect(published.headers.get('Cache-Control')).toBe('no-store');
      expect(lessonSchema.parse(await published.json()).status).toBe(
        'published',
      );
    }
    const patch = lessonCalls.find((request) => request.method === 'PATCH');
    expect(await patch?.json()).toEqual({ status: 'published' });
    const draft = await call(
      'POST',
      `${lessonsPath}/${ownDraft}/unpublish`,
      teacherA,
    );
    expect(lessonSchema.parse(await draft.json()).status).toBe('draft');
  });

  it("does not publish another teacher's lesson", async () => {
    stubSupabase(teacherA, 'Teacher');
    await expectProblem(
      await call('POST', `${lessonsPath}/${otherDraft}/publish`, teacherA),
      404,
      'LESSON_NOT_FOUND',
    );
    expect(rows.find((row) => row.id === otherDraft)?.status).toBe('draft');
  });

  it('refuses to publish a lesson without content', async () => {
    stubSupabase(teacherA, 'Teacher', {
      writeError: {
        code: '23514',
        message:
          'new row for relation "lessons" violates check constraint "lessons_published_has_content"',
      },
    });
    await expectProblem(
      await call('POST', `${lessonsPath}/${ownDraft}/publish`, teacherA),
      409,
      'LESSON_EMPTY',
    );
  });

  it('keeps students from publishing', async () => {
    const student = crypto.randomUUID();
    const { lessonCalls } = stubSupabase(student, 'Student');
    await expectProblem(
      await call('POST', `${lessonsPath}/${ownDraft}/publish`, student),
      403,
      'FORBIDDEN',
    );
    expect(lessonCalls).toHaveLength(0);
  });

  const orderPath = `/api/v1/admin/topics/${topicId}/lesson-order`;

  it('reorders lessons of a topic in one call', async () => {
    const { reorderCalls } = stubSupabase(teacherA, 'Teacher');
    const response = await call('PUT', orderPath, teacherA, {
      lessonIds: [ownPublished, ownDraft],
    });
    expect(response.status).toBe(204);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(reorderCalls).toEqual([
      { p_topic_id: topicId, p_lesson_ids: [ownPublished, ownDraft] },
    ]);
  });

  it('answers 404 when a listed lesson is foreign, elsewhere or hidden', async () => {
    for (const code of ['P0002', '42501']) {
      vi.unstubAllGlobals();
      stubSupabase(teacherA, 'Teacher', {
        reorderError: { code, message: 'refused' },
      });
      await expectProblem(
        await call('PUT', orderPath, teacherA, {
          lessonIds: [otherDraft, ownDraft],
        }),
        404,
        'LESSON_NOT_FOUND',
      );
    }
  });

  it('rejects empty, duplicate, oversized or malformed orders', async () => {
    const { reorderCalls } = stubSupabase(teacherA, 'Teacher');
    for (const body of [
      { lessonIds: [] },
      { lessonIds: [ownDraft, ownDraft] },
      { lessonIds: Array.from({ length: 51 }, () => crypto.randomUUID()) },
      { lessonIds: ['not-a-uuid'] },
      { lessonIds: [ownDraft], extra: true },
    ]) {
      await expectProblem(
        await call('PUT', orderPath, teacherA, body),
        400,
        'INVALID_LESSON_INPUT',
      );
    }
    await expectProblem(
      await call('PUT', '/api/v1/admin/topics/nope/lesson-order', teacherA, {
        lessonIds: [ownDraft],
      }),
      400,
      'INVALID_LESSON_INPUT',
    );
    expect(reorderCalls).toHaveLength(0);
  });

  it('keeps students from reordering', async () => {
    const student = crypto.randomUUID();
    const { reorderCalls } = stubSupabase(student, 'Student');
    await expectProblem(
      await call('PUT', orderPath, student, { lessonIds: [ownDraft] }),
      403,
      'FORBIDDEN',
    );
    expect(reorderCalls).toHaveLength(0);
  });

  it('returns 503 when the lesson store fails', async () => {
    stubSupabase(teacherA, 'Teacher', { failLessons: true });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await expectProblem(
      await call('GET', lessonsPath, teacherA),
      503,
      'LESSONS_UNAVAILABLE',
    );
  });

  it('documents the lesson routes in OpenAPI', async () => {
    const response = await app.request('/api/v1/openapi.json');
    const spec = (await response.json()) as {
      paths: Record<string, Record<string, { responses: object }>>;
    };
    expect(Object.keys(spec.paths[lessonsPath] ?? {}).sort()).toEqual([
      'get',
      'post',
    ]);
    expect(Object.keys(spec.paths[`${lessonsPath}/{id}`] ?? {}).sort()).toEqual(
      ['delete', 'get', 'put'],
    );
    for (const action of ['publish', 'unpublish']) {
      expect(
        Object.keys(
          spec.paths[`${lessonsPath}/{id}/${action}`]?.post?.responses ?? {},
        ),
      ).toEqual(expect.arrayContaining(['200', '401', '403', '404', '409']));
    }
    expect(
      Object.keys(
        spec.paths['/api/v1/admin/topics/{topicId}/lesson-order']?.put
          ?.responses ?? {},
      ),
    ).toEqual(expect.arrayContaining(['204', '400', '401', '403', '404']));
    expect(Object.keys(spec.paths[lessonsPath]?.post?.responses ?? {})).toEqual(
      expect.arrayContaining(['201', '400', '401', '403', '409', '503']),
    );
  });
});
