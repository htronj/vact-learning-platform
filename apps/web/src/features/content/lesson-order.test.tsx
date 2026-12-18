import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Lesson } from '@vact/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fetchTopicAuthoringLessons,
  lessonKeys,
  LessonRequestError,
  reorderLessons,
} from './lesson-api';
import { LessonEditorPage } from './lesson-editor-page';
import { LessonOrder, moveLesson, orderErrorMessage } from './lesson-order';

const topicId = '00000000-0000-4000-8000-000000001702';
const ids = [
  '00000000-0000-4000-8000-000000001901',
  '00000000-0000-4000-8000-000000001902',
  '00000000-0000-4000-8000-000000001903',
];
const lesson = (id: string, sortOrder: number): Lesson => ({
  id,
  topicId,
  title: `Bài ${sortOrder}`,
  content: 'Nội dung',
  lessonType: null,
  sortOrder,
  status: sortOrder === 2 ? 'draft' : 'published',
  createdBy: '00000000-0000-4000-8000-000000000003',
  createdAt: '2026-12-18T00:00:00Z',
  updatedAt: '2026-12-18T00:00:00Z',
});
const lessons = ids.map((id, index) => lesson(id, index + 1));
const page = (items: Lesson[]) => ({
  items,
  page: 1,
  pageSize: 50,
  totalItems: items.length,
  totalPages: 1,
});

const client = () =>
  new QueryClient({
    defaultOptions: { queries: { retry: false, retryOnMount: false } },
  });

const wrap = (queryClient: QueryClient, node: React.ReactNode) =>
  renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/teacher/cms/lessons/${ids[0]}`]}>
        <Routes>
          <Route path="/teacher/cms/lessons/:lessonId" element={node} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

afterEach(() => vi.unstubAllGlobals());

describe('T019.6 moving lessons', () => {
  it('swaps a lesson with its neighbour and ignores moves past the ends', () => {
    expect(moveLesson(ids, 1, -1)).toEqual([ids[1], ids[0], ids[2]]);
    expect(moveLesson(ids, 1, 1)).toEqual([ids[0], ids[2], ids[1]]);
    expect(moveLesson(ids, 0, -1)).toEqual(ids);
    expect(moveLesson(ids, 2, 1)).toEqual(ids);
  });

  it('lists the topic lessons in order with move buttons in the editor', () => {
    const queryClient = client();
    queryClient.setQueryData(lessonKeys.detail(ids[0]!), lessons[0]);
    queryClient.setQueryData(['topic', topicId], null);
    queryClient.setQueryData(lessonKeys.topic(topicId), page(lessons));
    const html = wrap(queryClient, <LessonEditorPage />);
    expect(html).toContain('Thứ tự trong chuyên đề');
    expect(html.indexOf('Bài 1')).toBeLessThan(html.indexOf('Bài 2'));
    expect(html.indexOf('Bài 2')).toBeLessThan(html.indexOf('Bài 3'));
    expect(html).toContain('aria-current="true"');
    expect(html).toContain('aria-label="Đưa “Bài 2” lên"');
    // The first cannot move up and the last cannot move down.
    expect(html).toMatch(/disabled="" aria-label="Đưa “Bài 1” lên"/);
    expect(html).toMatch(/disabled="" aria-label="Đưa “Bài 3” xuống"/);
    expect(html).not.toMatch(/disabled="" aria-label="Đưa “Bài 2” lên"/);
  });

  it('locks the order while the editor has unsaved changes', () => {
    const queryClient = client();
    queryClient.setQueryData(lessonKeys.topic(topicId), page(lessons));
    const html = wrap(
      queryClient,
      <LessonOrder lesson={lessons[0]!} locked onSaved={() => {}} />,
    );
    expect(html).toContain('Lưu thay đổi trước khi đổi thứ tự.');
    expect(html).not.toMatch(
      /<button type="button" class="button small" aria-/,
    );
  });

  it('hides the section when the topic has a single lesson', () => {
    const queryClient = client();
    queryClient.setQueryData(lessonKeys.topic(topicId), page([lessons[0]!]));
    expect(
      wrap(
        queryClient,
        <LessonOrder lesson={lessons[0]!} locked={false} onSaved={() => {}} />,
      ),
    ).toBe('');
  });

  it('reads the topic lessons and saves the order in one request', async () => {
    const calls: Request[] = [];
    vi.stubGlobal(
      'fetch',
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(
          new URL(String(input), 'http://localhost'),
          init,
        );
        calls.push(request.clone());
        return request.method === 'PUT'
          ? new Response(null, { status: 204 })
          : Response.json(page(lessons));
      },
    );
    await fetchTopicAuthoringLessons(topicId, undefined, async () => 't');
    await expect(
      reorderLessons(topicId, [ids[1]!, ids[0]!], async () => 't'),
    ).resolves.toBeNull();
    const [read, write] = calls;
    expect(new URL(read!.url).search).toBe(`?topicId=${topicId}&pageSize=50`);
    expect(`${write!.method} ${new URL(write!.url).pathname}`).toBe(
      `PUT /api/v1/admin/topics/${topicId}/lesson-order`,
    );
    expect(await write!.json()).toEqual({ lessonIds: [ids[1], ids[0]] });
  });

  it('explains why the order was not saved', () => {
    expect(orderErrorMessage(new LessonRequestError('not-found'))).toMatch(
      /đã thay đổi/,
    );
    expect(orderErrorMessage(new LessonRequestError('unavailable'))).toMatch(
      /Không lưu được/,
    );
  });
});
