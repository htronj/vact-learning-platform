import {
  MutationObserver,
  onlineManager,
  QueryClient,
  QueryClientProvider,
  QueryObserver,
} from '@tanstack/react-query';
import type { Lesson, PublishedLesson } from '@vact/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AccountProvider } from '../auth/account-context';
import {
  lessonCompletionMutationOptions,
  publishedLessonQueryOptions,
  saveLessonProgress,
  topicLessonsQueryOptions,
  topicProgressQueryOptions,
} from './learner-lesson-api';
import { lessonKeys, LessonRequestError, setLessonStatus } from './lesson-api';
import { LessonEditorPage, publishErrorMessage } from './lesson-editor-page';
import { LessonPage } from './lesson-page';
import { TopicLessons } from './topic-lessons';

const topicId = '00000000-0000-4000-8000-000000001702';
const lessonId = '00000000-0000-4000-8000-000000001901';
const learnerId = '00000000-0000-4000-8000-000000002401';
const otherLearnerId = '00000000-0000-4000-8000-000000002402';
const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }));
vi.mock('../auth/supabase-client', () => ({
  supabaseClient: { auth: { getSession } },
}));
const published: PublishedLesson = {
  id: lessonId,
  topicId,
  title: 'Khoảng cách',
  content: 'Nội dung',
  lessonType: 'Lý thuyết',
  sortOrder: 1,
};

const client = () =>
  new QueryClient({
    defaultOptions: { queries: { retry: false, retryOnMount: false } },
  });

const render = (path: string, queryClient: QueryClient, userId = learnerId) =>
  renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <AccountProvider
        hasOverride
        override={{ userId, profileStatus: 'success', retryProfile: () => {} }}
      >
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route
              path="/learn/:subjectCode/:topicId/lessons/:lessonId"
              element={<LessonPage />}
            />
            <Route
              path="/learn/:subjectCode/:topicId"
              element={<TopicLessons subjectCode="math" topicId={topicId} />}
            />
            <Route
              path="/teacher/cms/lessons/:lessonId"
              element={<LessonEditorPage />}
            />
          </Routes>
        </MemoryRouter>
      </AccountProvider>
    </QueryClientProvider>,
  );

afterEach(() => {
  vi.unstubAllGlobals();
  getSession.mockReset();
});

describe('T019.5 learner lesson page', () => {
  const lessonUrl = `/learn/math/${topicId}/lessons/${lessonId}`;

  it('shows a published lesson the way the editor previews it', () => {
    const queryClient = client();
    queryClient.setQueryData(
      publishedLessonQueryOptions(lessonId).queryKey,
      published,
    );
    const html = render(lessonUrl, queryClient);
    expect(html).toContain('<h1 id="lesson-title">Khoảng cách</h1>');
    expect(html).toContain('class="card lesson-article"');
    expect(html).toContain(`href="/learn/math/${topicId}"`);
  });

  it('answers not found for a lesson under another topic or a bad id', () => {
    const queryClient = client();
    queryClient.setQueryData(publishedLessonQueryOptions(lessonId).queryKey, {
      ...published,
      topicId: '00000000-0000-4000-8000-000000001703',
    });
    expect(render(lessonUrl, queryClient)).toContain(
      'Không tìm thấy bài giảng',
    );
    expect(
      render(`/learn/math/${topicId}/lessons/not-a-lesson`, client()),
    ).toContain('Không tìm thấy bài giảng');
  });

  it('lists published lessons on the topic page, with an empty state', () => {
    const queryClient = client();
    queryClient.setQueryData(topicLessonsQueryOptions(topicId).queryKey, {
      items: [
        {
          id: lessonId,
          topicId,
          title: published.title,
          lessonType: published.lessonType,
          sortOrder: 1,
        },
      ],
      page: 1,
      pageSize: 50,
      totalItems: 1,
      totalPages: 1,
    });
    const html = render(`/learn/math/${topicId}`, queryClient);
    expect(html).toContain(`href="/learn/math/${topicId}/lessons/${lessonId}"`);

    const empty = client();
    empty.setQueryData(topicLessonsQueryOptions(topicId).queryKey, {
      items: [],
      page: 1,
      pageSize: 50,
      totalItems: 0,
      totalPages: 0,
    });
    expect(render(`/learn/math/${topicId}`, empty)).toContain(
      'chưa có bài giảng được công bố',
    );
  });

  it('maps learner read failures: 404 is not found, no session asks to sign in', async () => {
    vi.stubGlobal('fetch', async () =>
      Response.json({ code: 'LESSON_NOT_FOUND' }, { status: 404 }),
    );
    await expect(
      publishedLessonQueryOptions(lessonId, async () => 't').queryFn!(
        {} as never,
      ),
    ).rejects.toMatchObject({ kind: 'not-found' });
    await expect(
      publishedLessonQueryOptions(lessonId, async () => undefined).queryFn!(
        {} as never,
      ),
    ).rejects.toMatchObject({ kind: 'unauthorized' });
  });
});

describe('T019.5 publishing from the editor', () => {
  const draft: Lesson = {
    ...published,
    status: 'draft',
    createdBy: '00000000-0000-4000-8000-000000000003',
    createdAt: '2026-12-18T00:00:00Z',
    updatedAt: '2026-12-18T00:00:00Z',
  };
  const editor = (lesson: Lesson) => {
    const queryClient = client();
    queryClient.setQueryData(lessonKeys.detail(lessonId), lesson);
    queryClient.setQueryData(['topic', topicId], null);
    return render(`/teacher/cms/lessons/${lessonId}`, queryClient);
  };

  it('offers Publish for a draft and Unpublish for a published lesson', () => {
    const draftHtml = editor(draft);
    expect(draftHtml).toContain('>Công bố</button>');
    expect(draftHtml).toContain('Xem trước');
    expect(editor({ ...draft, status: 'published' })).toContain(
      '>Chuyển về nháp</button>',
    );
  });

  it('calls the publish and unpublish endpoints', async () => {
    const calls: Request[] = [];
    vi.stubGlobal(
      'fetch',
      async (input: RequestInfo | URL, init?: RequestInit) => {
        calls.push(
          new Request(new URL(String(input), 'http://localhost'), init),
        );
        return Response.json({ ...draft, status: 'published' });
      },
    );
    await setLessonStatus(lessonId, 'published', async () => 't');
    await setLessonStatus(lessonId, 'draft', async () => 't');
    expect(
      calls.map((call) => `${call.method} ${new URL(call.url).pathname}`),
    ).toEqual([
      `POST /api/v1/admin/lessons/${lessonId}/publish`,
      `POST /api/v1/admin/lessons/${lessonId}/unpublish`,
    ]);
  });

  it('explains why publishing failed', () => {
    expect(
      publishErrorMessage(new LessonRequestError('conflict', 'LESSON_EMPTY')),
    ).toMatch(/cần có nội dung/);
    expect(
      publishErrorMessage(
        new LessonRequestError('conflict', 'LESSON_TOPIC_CONFLICT'),
      ),
    ).toMatch(/bị ẩn/);
  });
});

describe('T022.3 learner progress', () => {
  const topicUrl = `/learn/math/${topicId}`;
  const lessonUrl = `${topicUrl}/lessons/${lessonId}`;
  const completedAt = '2026-12-19T10:00:00Z';
  const token = async () => 'test-learner-token';
  const progressKey = topicProgressQueryOptions(topicId, learnerId).queryKey;
  const progress = {
    topicId,
    lessonCount: 3,
    completedCount: 1,
    percent: 33,
    lessons: [
      {
        lessonId,
        status: 'completed' as const,
        progressPercent: 100,
        completedAt,
      },
    ],
  };

  function seedTopicLessons(queryClient: QueryClient) {
    queryClient.setQueryData(topicLessonsQueryOptions(topicId).queryKey, {
      items: [
        {
          id: lessonId,
          topicId,
          title: published.title,
          lessonType: published.lessonType,
          sortOrder: 1,
        },
      ],
      page: 1,
      pageSize: 50,
      totalItems: 3,
      totalPages: 1,
    });
  }

  function seedLesson(queryClient: QueryClient) {
    queryClient.setQueryData(publishedLessonQueryOptions(lessonId).queryKey, {
      ...published,
      content: null,
    });
  }

  it('shows the accessible topic summary and the completed lesson marker', () => {
    const queryClient = client();
    seedTopicLessons(queryClient);
    queryClient.setQueryData(progressKey, progress);
    const html = render(topicUrl, queryClient);
    expect(html).toContain('Tiến độ: 33% (1/3 bài)');
    expect(html).toContain(
      '<progress aria-labelledby="topic-progress-label" max="100" value="33"',
    );
    expect(html).toContain('class="badge success">Đã hoàn thành');
  });

  it('does not show another account’s cached progress for the same topic', () => {
    const queryClient = client();
    seedTopicLessons(queryClient);
    seedLesson(queryClient);
    queryClient.setQueryData(progressKey, progress);

    expect(render(topicUrl, queryClient, otherLearnerId)).not.toContain('33%');
    expect(render(lessonUrl, queryClient, otherLearnerId)).not.toContain(
      'Bỏ đánh dấu',
    );
  });

  it('keeps showing lessons if progress fails to load', async () => {
    const queryClient = client();
    seedTopicLessons(queryClient);
    await queryClient.prefetchQuery({
      queryKey: progressKey,
      queryFn: () => Promise.reject(new LessonRequestError('unavailable')),
    });
    const html = render(topicUrl, queryClient);
    expect(html).toContain('Không tải được tiến độ chuyên đề.');
    expect(html).toContain(`href="${lessonUrl}"`);
  });

  it('renders the completion action or the saved date and undo action', () => {
    const queryClient = client();
    seedLesson(queryClient);
    queryClient.setQueryData(progressKey, {
      ...progress,
      percent: 0,
      completedCount: 0,
      lessons: [],
    });
    expect(render(lessonUrl, queryClient)).toContain(
      '>Đánh dấu hoàn thành</button>',
    );
    queryClient.setQueryData(progressKey, progress);
    const html = render(lessonUrl, queryClient);
    expect(html).toContain('Đã hoàn thành');
    expect(html).toContain(`<time dateTime="${completedAt}">19/12/2026</time>`);
    expect(html).toContain('>Bỏ đánh dấu</button>');
  });

  it('loads saved completion and undo into a fresh cache after each write', async () => {
    let saved: boolean | undefined;
    const writes: Request[] = [];
    const reads: Request[] = [];
    vi.stubGlobal(
      'fetch',
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(
          new URL(String(input), 'http://localhost'),
          init,
        );
        if (request.method === 'PUT') {
          writes.push(request);
          const body = (await request.clone().json()) as { completed: boolean };
          saved = body.completed;
        } else {
          reads.push(request);
        }
        const row = {
          lessonId,
          status: saved ? 'completed' : 'in_progress',
          progressPercent: saved ? 100 : 0,
          completedAt: saved ? completedAt : null,
        };
        return Response.json(
          request.method === 'PUT'
            ? { ...row, updatedAt: completedAt }
            : {
                ...progress,
                percent: saved ? 33 : 0,
                completedCount: saved ? 1 : 0,
                lessons: saved === undefined ? [] : [row],
              },
        );
      },
    );

    for (const completed of [true, false]) {
      const body = { progressPercent: completed ? 100 : 0, completed };
      await saveLessonProgress(lessonId, body, token);
      const request = writes.at(-1);
      expect(request?.url).toBe(
        `http://localhost/api/v1/lessons/${lessonId}/progress`,
      );
      expect(request?.headers.get('Authorization')).toBe(
        'Bearer test-learner-token',
      );
      expect(request?.headers.get('Content-Type')).toBe('application/json');
      expect(await request?.json()).toEqual(body);

      const fresh = client();
      seedLesson(fresh);
      seedTopicLessons(fresh);
      await fresh.fetchQuery(
        topicProgressQueryOptions(topicId, learnerId, token),
      );
      expect(render(lessonUrl, fresh)).toContain(
        completed ? 'Bỏ đánh dấu' : 'Đánh dấu hoàn thành',
      );
      expect(render(topicUrl, fresh)).toContain(
        completed ? 'Tiến độ: 33% (1/3 bài)' : 'Tiến độ: 0% (0/3 bài)',
      );
    }
    expect(reads.map((request) => request.url)).toEqual(
      Array(2).fill(`http://localhost/api/v1/topics/${topicId}/progress`),
    );
  });

  it('uses the saved row even when the follow-up read fails', async () => {
    const queryClient = client();
    seedTopicLessons(queryClient);
    seedLesson(queryClient);
    queryClient.setQueryData(progressKey, {
      ...progress,
      completedCount: 0,
      percent: 0,
      lessons: [],
    });
    getSession.mockResolvedValue({
      data: {
        session: { user: { id: learnerId }, access_token: await token() },
      },
    });
    const observer = new QueryObserver(queryClient, {
      ...topicProgressQueryOptions(topicId, learnerId, token),
      refetchOnMount: false,
      retry: false,
    });
    const unsubscribe = observer.subscribe(() => {});
    vi.stubGlobal(
      'fetch',
      async (_input: RequestInfo | URL, init?: RequestInit) =>
        init?.method === 'PUT'
          ? Response.json({ ...progress.lessons[0], updatedAt: completedAt })
          : new Response(null, { status: 503 }),
    );
    try {
      const mutation = new MutationObserver(
        queryClient,
        lessonCompletionMutationOptions(
          queryClient,
          topicId,
          learnerId,
          lessonId,
        ),
      );
      await mutation.mutate(true);
      expect(queryClient.getQueryData(progressKey)).toEqual(progress);
      await vi.waitFor(() =>
        expect(observer.getCurrentResult().isError).toBe(true),
      );
      expect(render(lessonUrl, queryClient)).toContain('Bỏ đánh dấu');
    } finally {
      unsubscribe();
    }
  });

  it('rejects a queued completion when a different account is now signed in', async () => {
    const queryClient = client();
    const request = vi.fn();
    vi.stubGlobal('fetch', request);
    const mutation = new MutationObserver(
      queryClient,
      lessonCompletionMutationOptions(
        queryClient,
        topicId,
        learnerId,
        lessonId,
      ),
    );
    const wasOnline = onlineManager.isOnline();
    onlineManager.setOnline(false);
    try {
      const result = mutation.mutate(true);
      const rejected = expect(result).rejects.toMatchObject({
        kind: 'unauthorized',
      });
      expect(mutation.getCurrentResult().isPaused).toBe(true);
      getSession.mockResolvedValue({
        data: {
          session: {
            user: { id: otherLearnerId },
            access_token: await token(),
          },
        },
      });
      onlineManager.setOnline(true);
      await queryClient.resumePausedMutations();
      await rejected;
      expect(request).not.toHaveBeenCalled();
    } finally {
      onlineManager.setOnline(wasOnline);
    }
  });

  it.each([
    [404, 'not-found'],
    [401, 'unauthorized'],
    [503, 'unavailable'],
  ])('maps a failed PUT (%i) to %s', async (status, kind) => {
    vi.stubGlobal('fetch', async () => new Response(null, { status }));
    await expect(
      saveLessonProgress(
        lessonId,
        { progressPercent: 100, completed: true },
        token,
      ),
    ).rejects.toMatchObject({ kind });
  });
});
