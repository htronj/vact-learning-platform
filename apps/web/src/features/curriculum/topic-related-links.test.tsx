import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type {
  PublishedLesson,
  ResourceSearchResponse,
  TopicDetailResponse,
  TopicLessonsResponse,
} from '@vact/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { AccountProvider } from '../auth/account-context';
import {
  publishedLessonQueryOptions,
  topicLessonsQueryOptions,
} from '../content/learner-lesson-api';
import { LessonPage } from '../content/lesson-page';
import { resourceKeys } from '../content/resource-api';
import { TopicLessons } from '../content/topic-lessons';
import { topicQueryKey } from './topic-api';
import { TopicRelatedResources } from './topic-related-resources';

const subjectId = '00000000-0000-4000-8000-000000000103';
const topicId = '00000000-0000-4000-8000-000000001702';
const lessonA = '00000000-0000-4000-8000-000000001901';
const lessonB = '00000000-0000-4000-8000-000000001902';
const lessonC = '00000000-0000-4000-8000-000000001903';
const resourceId = '00000000-0000-4000-8000-000000002001';
const userId = '00000000-0000-4000-8000-000000000001';

const studentAccount = {
  userId,
  name: 'Học sinh mẫu',
  roles: ['Student' as const],
  profileStatus: 'success' as const,
  retryProfile: () => {},
};

const topicDetail: TopicDetailResponse = {
  topic: {
    id: topicId,
    name: 'Phương trình đường thẳng',
    subjectId,
    subjectCode: 'math',
    parentId: null,
    description: null,
    sortOrder: 1,
  },
  children: [],
  breadcrumb: [],
};

const makeLessons = (
  items: TopicLessonsResponse['items'],
): TopicLessonsResponse => ({
  items,
  page: 1,
  pageSize: 50,
  totalItems: items.length,
  totalPages: items.length > 0 ? 1 : 0,
});

const lessonBody: PublishedLesson = {
  id: lessonB,
  topicId,
  title: 'Góc giữa hai đường thẳng',
  lessonType: 'theory',
  sortOrder: 2,
  content: 'Nội dung bài học mẫu.',
};

describe('T078.6 bidirectional links between topic, lessons, and resources', () => {
  it('links from a topic to valid lessons and shows map guidance when empty', () => {
    const withLessons = new QueryClient({
      defaultOptions: { queries: { retry: false, retryOnMount: false } },
    });
    withLessons.setQueryData(
      topicLessonsQueryOptions(topicId).queryKey,
      makeLessons([
        {
          id: lessonA,
          topicId,
          title: 'Khoảng cách từ điểm đến đường thẳng',
          lessonType: 'theory',
          sortOrder: 1,
        },
        {
          id: lessonB,
          topicId,
          title: 'Góc giữa hai đường thẳng',
          lessonType: 'theory',
          sortOrder: 2,
        },
      ]),
    );

    const htmlWithLessons = renderToStaticMarkup(
      <QueryClientProvider client={withLessons}>
        <AccountProvider hasOverride override={studentAccount}>
          <MemoryRouter>
            <TopicLessons subjectCode="math" topicId={topicId} />
          </MemoryRouter>
        </AccountProvider>
      </QueryClientProvider>,
    );
    expect(htmlWithLessons).toContain(
      `href="/learn/math/${topicId}/lessons/${lessonA}"`,
    );
    expect(htmlWithLessons).toContain(
      `href="/learn/math/${topicId}/lessons/${lessonB}"`,
    );

    const emptyClient = new QueryClient({
      defaultOptions: { queries: { retry: false, retryOnMount: false } },
    });
    emptyClient.setQueryData(
      topicLessonsQueryOptions(topicId).queryKey,
      makeLessons([]),
    );
    const htmlEmpty = renderToStaticMarkup(
      <QueryClientProvider client={emptyClient}>
        <AccountProvider hasOverride override={studentAccount}>
          <MemoryRouter>
            <TopicLessons subjectCode="math" topicId={topicId} />
          </MemoryRouter>
        </AccountProvider>
      </QueryClientProvider>,
    );
    expect(htmlEmpty).toContain('Chuyên đề này chưa có bài giảng được công bố');
    expect(htmlEmpty).toContain('href="/learn/math/map"');
  });

  it('links back from a lesson to its topic, knowledge map, and sibling lessons', () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, retryOnMount: false } },
    });
    client.setQueryData(publishedLessonQueryOptions(lessonB).queryKey, lessonBody);
    client.setQueryData(topicQueryKey(topicId), topicDetail);
    client.setQueryData(
      topicLessonsQueryOptions(topicId).queryKey,
      makeLessons([
        {
          id: lessonA,
          topicId,
          title: 'Khoảng cách từ điểm đến đường thẳng',
          lessonType: 'theory',
          sortOrder: 1,
        },
        {
          id: lessonB,
          topicId,
          title: 'Góc giữa hai đường thẳng',
          lessonType: 'theory',
          sortOrder: 2,
        },
        {
          id: lessonC,
          topicId,
          title: 'Vị trí tương đối',
          lessonType: 'practice',
          sortOrder: 3,
        },
      ]),
    );

    const html = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <AccountProvider hasOverride override={studentAccount}>
          <MemoryRouter
            initialEntries={[`/learn/math/${topicId}/lessons/${lessonB}`]}
          >
            <Routes>
              <Route
                path="learn/:subjectCode/:topicId/lessons/:lessonId"
                element={<LessonPage />}
              />
            </Routes>
          </MemoryRouter>
        </AccountProvider>
      </QueryClientProvider>,
    );

    expect(html).toContain('href="/learn/math/map"');
    expect(html).toContain(`href="/learn/math/${topicId}"`);
    expect(html).toContain('Phương trình đường thẳng');
    expect(html).toContain(
      `href="/learn/math/${topicId}/lessons/${lessonA}"`,
    );
    expect(html).toContain('Bài trước: Khoảng cách từ điểm đến đường thẳng');
    expect(html).toContain(
      `href="/learn/math/${topicId}/lessons/${lessonC}"`,
    );
    expect(html).toContain('Bài tiếp theo: Vị trí tương đối');
  });

  it('renders related topic resources and the empty state cleanly', () => {
    const filters = {
      topicId,
      page: 1,
      pageSize: 10,
      sort: 'newest' as const,
      savedOnly: false,
    };
    const withResources = new QueryClient({
      defaultOptions: { queries: { retry: false, retryOnMount: false } },
    });
    const payload: ResourceSearchResponse = {
      items: [
        {
          id: resourceId,
          title: 'Tổng hợp công thức đường thẳng Oxy',
          description: 'Tài liệu tóm tắt công thức trọng tâm.',
          resourceType: 'document',
          fileType: 'application/pdf',
          fileSize: 204800,
          createdAt: '2026-12-18T10:00:00Z',
          bookmarked: false,
        },
      ],
      page: 1,
      pageSize: 10,
      totalItems: 1,
      totalPages: 1,
    };
    withResources.setQueryData(resourceKeys.list(userId, filters), payload);

    const htmlWithResources = renderToStaticMarkup(
      <QueryClientProvider client={withResources}>
        <AccountProvider hasOverride override={studentAccount}>
          <MemoryRouter>
            <TopicRelatedResources topicId={topicId} />
          </MemoryRouter>
        </AccountProvider>
      </QueryClientProvider>,
    );
    expect(htmlWithResources).toContain('Tổng hợp công thức đường thẳng Oxy');
    expect(htmlWithResources).toContain('PDF');
    expect(htmlWithResources).toContain('href="/library?q=');

    const emptyResources = new QueryClient({
      defaultOptions: { queries: { retry: false, retryOnMount: false } },
    });
    emptyResources.setQueryData(resourceKeys.list(userId, filters), {
      items: [],
      page: 1,
      pageSize: 10,
      totalItems: 0,
      totalPages: 0,
    });
    const htmlEmpty = renderToStaticMarkup(
      <QueryClientProvider client={emptyResources}>
        <AccountProvider hasOverride override={studentAccount}>
          <MemoryRouter>
            <TopicRelatedResources topicId={topicId} />
          </MemoryRouter>
        </AccountProvider>
      </QueryClientProvider>,
    );
    expect(htmlEmpty).toContain('Chuyên đề này chưa có tài liệu liên quan.');
  });
});
