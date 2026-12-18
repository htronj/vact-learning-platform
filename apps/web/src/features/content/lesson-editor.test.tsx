import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type {
  AuthoringLessonsResponse,
  Lesson,
  SubjectTopic,
} from '@vact/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fetchAuthoringLessons,
  LessonRequestError,
  lessonKeys,
  saveLesson,
} from './lesson-api';
import {
  LessonEditorPage,
  saveErrorMessage,
  topicOptions,
} from './lesson-editor-page';
import { LessonListPage } from './lesson-list-page';

const subjectId = '00000000-0000-4000-8000-000000000103';
const topicId = '00000000-0000-4000-8000-000000001702';
const lessonId = '00000000-0000-4000-8000-000000001901';

const lesson: Lesson = {
  id: lessonId,
  topicId,
  title: 'Khoảng cách từ điểm đến đường thẳng',
  content: 'Công thức $d = \\frac{|ax_0 + by_0 + c|}{\\sqrt{a^2+b^2}}$',
  lessonType: 'Lý thuyết',
  sortOrder: 2,
  status: 'draft',
  createdBy: '00000000-0000-4000-8000-000000000003',
  createdAt: '2026-12-18T00:00:00Z',
  updatedAt: '2026-12-18T01:00:00Z',
};

function client() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, retryOnMount: false } },
  });
  queryClient.setQueryData(['subjects'], {
    items: [{ id: subjectId, name: 'Toán', code: 'math', sortOrder: 3 }],
  });
  queryClient.setQueryData(['subject-topics', subjectId], {
    items: [
      {
        id: '00000000-0000-4000-8000-000000001701',
        name: 'Hình học Oxy',
        parentId: null,
        sortOrder: 1,
      },
      {
        id: topicId,
        name: 'Đường thẳng',
        parentId: '00000000-0000-4000-8000-000000001701',
        sortOrder: 1,
      },
    ],
  });
  return queryClient;
}

const render = (path: string, queryClient = client()) =>
  renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/teacher/cms" element={<LessonListPage />} />
          <Route
            path="/teacher/cms/lessons/:lessonId"
            element={<LessonEditorPage />}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('T019.4 lesson editor', () => {
  it('opens an empty create form with Markdown and LaTeX tools', () => {
    const html = render('/teacher/cms/lessons/new');
    expect(html).toContain('<h1>Tạo bài giảng</h1>');
    expect(html).toContain('Nội dung (Markdown + LaTeX)');
    expect(html).toContain('Công thức trong dòng');
    expect(html).toContain('Chọn môn học trước');
    expect(html).toContain('Lưu bản nháp');
    expect(html).not.toContain('aria-invalid="true"');
  });

  it('opens the edit form filled from the fixture lesson', () => {
    const queryClient = client();
    queryClient.setQueryData(lessonKeys.detail(lessonId), lesson);
    queryClient.setQueryData(['topic', topicId], {
      topic: {
        id: topicId,
        name: 'Đường thẳng',
        subjectId,
        subjectCode: 'math',
        parentId: null,
        description: null,
        sortOrder: 1,
      },
      children: [],
      breadcrumb: [],
    });
    const html = render(`/teacher/cms/lessons/${lessonId}`, queryClient);
    expect(html).toContain('<h1>Sửa bài giảng</h1>');
    expect(html).toContain('value="Khoảng cách từ điểm đến đường thẳng"');
    expect(html).toContain('value="Lý thuyết"');
    expect(html).toContain('value="2"');
    expect(html).toContain('$d = \\frac{|ax_0 + by_0 + c|}');
    expect(html).toMatch(
      new RegExp(`<option value="${subjectId}" selected="">Toán</option>`),
    );
    expect(html).toContain('— Đường thẳng');
  });

  it('warns that edits to a published lesson are visible at once', () => {
    const queryClient = client();
    queryClient.setQueryData(lessonKeys.detail(lessonId), {
      ...lesson,
      status: 'published',
    });
    queryClient.setQueryData(['topic', topicId], null);
    expect(render(`/teacher/cms/lessons/${lessonId}`, queryClient)).toContain(
      'Bài đã công bố',
    );
  });

  it('shows not-found for an id that is not a UUID', () => {
    expect(render('/teacher/cms/lessons/not-an-id')).toContain(
      'Không tìm thấy bài giảng',
    );
  });

  it('orders topic options depth-first like the tree', () => {
    const topics: SubjectTopic[] = [
      { id: 'b', name: 'B', parentId: null, sortOrder: 2 },
      { id: 'a', name: 'A', parentId: null, sortOrder: 1 },
      { id: 'a2', name: 'A2', parentId: 'a', sortOrder: 2 },
      { id: 'a1', name: 'A1', parentId: 'a', sortOrder: 1 },
      { id: 'orphan', name: 'Lẻ', parentId: 'hidden', sortOrder: 1 },
    ];
    expect(topicOptions(topics).map((option) => option.label)).toEqual([
      'A',
      '— A1',
      '— A2',
      'B',
      'Lẻ',
    ]);
  });

  it('explains save failures without losing the form', () => {
    expect(saveErrorMessage(new LessonRequestError('unavailable'))).toMatch(
      /Nội dung vẫn còn trên form/,
    );
    expect(
      saveErrorMessage(
        new LessonRequestError('conflict', 'LESSON_TOPIC_CONFLICT'),
      ),
    ).toMatch(/Chuyên đề không tồn tại/);
    expect(saveErrorMessage(new LessonRequestError('unauthorized'))).toMatch(
      /Đăng nhập lại/,
    );
  });
});

describe('T019.4 lesson list', () => {
  const page = (items: Lesson[]): AuthoringLessonsResponse => ({
    items,
    page: 1,
    pageSize: 50,
    totalItems: items.length,
    totalPages: items.length ? 1 : 0,
  });

  it('lists the author’s lessons with their status', () => {
    const queryClient = client();
    queryClient.setQueryData(
      lessonKeys.list(1),
      page([
        lesson,
        {
          ...lesson,
          id: topicId,
          title: 'Bài đã công bố',
          status: 'published',
        },
      ]),
    );
    const html = render('/teacher/cms', queryClient);
    expect(html).toContain(`href="/teacher/cms/lessons/${lessonId}"`);
    expect(html).toContain('Bản nháp');
    expect(html).toContain('Đã công bố');
    expect(html).toContain('href="/teacher/cms/lessons/new"');
  });

  it('shows an empty state and a loading state', () => {
    const queryClient = client();
    queryClient.setQueryData(lessonKeys.list(1), page([]));
    expect(render('/teacher/cms', queryClient)).toContain(
      'Chưa có bài giảng nào',
    );
    expect(render('/teacher/cms')).toContain('Đang tải bài giảng…');
  });
});

describe('T019.4 lesson requests', () => {
  const getToken = async () => 'test-token';

  it('sends the bearer token and maps problems to failure kinds', async () => {
    const calls: Request[] = [];
    vi.stubGlobal(
      'fetch',
      async (input: RequestInfo | URL, init?: RequestInit) => {
        calls.push(
          new Request(new URL(String(input), 'http://localhost'), init),
        );
        return Response.json(
          {
            title: 'Conflict',
            status: 409,
            code: 'LESSON_TOPIC_CONFLICT',
            requestId: 'r',
          },
          { status: 409 },
        );
      },
    );
    const error = await saveLesson(
      lessonId,
      { topicId, title: 'T', content: null, lessonType: null, sortOrder: 1 },
      getToken,
    ).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(LessonRequestError);
    expect(error).toMatchObject({
      kind: 'conflict',
      code: 'LESSON_TOPIC_CONFLICT',
    });
    expect(calls[0]?.method).toBe('PUT');
    expect(new URL(calls[0]?.url ?? '').pathname).toBe(
      `/api/v1/admin/lessons/${lessonId}`,
    );
    expect(calls[0]?.headers.get('Authorization')).toBe('Bearer test-token');
    expect(await calls[0]?.json()).toMatchObject({ title: 'T', topicId });
  });

  it('fails as unauthorized without a session and as unavailable offline', async () => {
    const fetchSpy = vi.fn(async () => {
      throw new TypeError('offline');
    });
    vi.stubGlobal('fetch', fetchSpy);
    await expect(
      fetchAuthoringLessons(1, undefined, async () => undefined),
    ).rejects.toMatchObject({ kind: 'unauthorized' });
    expect(fetchSpy).not.toHaveBeenCalled();
    await expect(
      fetchAuthoringLessons(1, undefined, getToken),
    ).rejects.toMatchObject({ kind: 'unavailable' });
  });
});
