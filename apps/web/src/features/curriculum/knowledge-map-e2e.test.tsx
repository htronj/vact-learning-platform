import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type {
  KnowledgeMapResponse,
  PublishedLesson,
  TopicDetailResponse,
  TopicLessonsResponse,
} from '@vact/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { AccountProvider } from '../auth/account-context';
import type { AccountIdentity } from '../auth/use-account-identity';
import {
  publishedLessonQueryOptions,
  topicLessonsQueryOptions,
} from '../content/learner-lesson-api';
import { LessonPage } from '../content/lesson-page';
import { LessonRequestError } from '../content/lesson-api';
import { resourceKeys } from '../content/resource-api';
import {
  curriculumSubjectsQueryKey,
  knowledgeMapQueryKey,
  KnowledgeMapRequestError,
} from './knowledge-map-api';
import { KnowledgeMapPage } from './knowledge-map-page';
import { topicQueryKey, TopicRequestError } from './topic-api';
import { TopicPage } from './topic-page';

const subjectId = '00000000-0000-4000-8000-000000000103';
const nodeA = '00000000-0000-4000-8000-000000007881';
const nodeB = '00000000-0000-4000-8000-000000007882';
const nodeC = '00000000-0000-4000-8000-000000007883';
const nodeD = '00000000-0000-4000-8000-000000007884';
const lessonD1 = '00000000-0000-4000-8000-000000007891';
const lessonD2 = '00000000-0000-4000-8000-000000007892';

const studentA: AccountIdentity = {
  userId: '00000000-0000-4000-8000-000000007871',
  name: 'Học sinh A',
  roles: ['Student'],
  profileStatus: 'success',
  retryProfile: () => {},
};

const studentB: AccountIdentity = {
  userId: '00000000-0000-4000-8000-000000007872',
  name: 'Học sinh B',
  roles: ['Student'],
  profileStatus: 'success',
  retryProfile: () => {},
};

const diamondEdges = [
  { prerequisiteTopicId: nodeA, topicId: nodeB },
  { prerequisiteTopicId: nodeA, topicId: nodeC },
  { prerequisiteTopicId: nodeB, topicId: nodeD },
  { prerequisiteTopicId: nodeC, topicId: nodeD },
];

const makeDiamondMap = (percents: {
  a: number;
  b: number;
  c: number;
  d: number;
}): KnowledgeMapResponse => ({
  subject: { id: subjectId, name: 'Toán học', code: 'math' },
  nodes: [
    {
      id: nodeA,
      name: 'Nền tảng Vectơ',
      parentId: null,
      description: null,
      sortOrder: 1,
      lessonCount: 2,
      completedCount: Math.round((percents.a / 100) * 2),
      percent: percents.a,
    },
    {
      id: nodeB,
      name: 'Đường thẳng Oxy',
      parentId: null,
      description: null,
      sortOrder: 2,
      lessonCount: 2,
      completedCount: Math.round((percents.b / 100) * 2),
      percent: percents.b,
    },
    {
      id: nodeC,
      name: 'Góc và khoảng cách',
      parentId: null,
      description: null,
      sortOrder: 3,
      lessonCount: 2,
      completedCount: Math.round((percents.c / 100) * 2),
      percent: percents.c,
    },
    {
      id: nodeD,
      name: 'Đường tròn tổng hợp',
      parentId: null,
      description: 'Kết hợp cả đường thẳng và khoảng cách.',
      sortOrder: 4,
      lessonCount: 2,
      completedCount: Math.round((percents.d / 100) * 2),
      percent: percents.d,
    },
  ],
  edges: diamondEdges,
});

function renderAt(
  client: QueryClient,
  path: string,
  account: AccountIdentity | null,
  options: { demo?: boolean; initialMode?: 'graph' | 'list' } = {},
) {
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <AccountProvider hasOverride override={account}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route
              path="learn/:subjectCode/map"
              element={
                <KnowledgeMapPage
                  demo={options.demo ?? false}
                  initialMode={options.initialMode ?? 'graph'}
                />
              }
            />
            <Route path="learn/:subjectCode/:topicId" element={<TopicPage />} />
            <Route
              path="learn/:subjectCode/:topicId/lessons/:lessonId"
              element={<LessonPage />}
            />
          </Routes>
        </MemoryRouter>
      </AccountProvider>
    </QueryClientProvider>,
  );
}

describe('T078.7 knowledge map end-to-end navigation and progress isolation', () => {
  it('isolates per-user progress across Student A and Student B on the same QueryClient', () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, retryOnMount: false } },
    });
    const subjectList = {
      items: [{ id: subjectId, code: 'math', name: 'Toán học', sortOrder: 3 }],
    };

    client.setQueryData(curriculumSubjectsQueryKey(studentA.userId), subjectList);
    client.setQueryData(
      knowledgeMapQueryKey(subjectId, studentA.userId),
      makeDiamondMap({ a: 100, b: 100, c: 50, d: 0 }),
    );
    client.setQueryData(curriculumSubjectsQueryKey(studentB.userId), subjectList);
    client.setQueryData(
      knowledgeMapQueryKey(subjectId, studentB.userId),
      makeDiamondMap({ a: 0, b: 0, c: 0, d: 0 }),
    );

    const htmlA = renderAt(client, '/learn/math/map', studentA, {
      initialMode: 'list',
    });
    expect(htmlA).toContain('2/4 chuyên đề hoàn thành (50%)');
    expect(htmlA).toContain('Thiếu 1/2 chuyên đề nền');

    const htmlB = renderAt(client, '/learn/math/map', studentB, {
      initialMode: 'list',
    });
    expect(htmlB).toContain('0/4 chuyên đề hoàn thành (0%)');
    expect(htmlB).toContain('Thiếu 2/2 chuyên đề nền');
    expect(htmlB).not.toContain('2/4 chuyên đề hoàn thành');

    // TopicPage's embedded prerequisite section also isolates progress by userId.
    client.setQueryData(topicQueryKey(nodeD), {
      topic: {
        id: nodeD,
        name: 'Đường tròn tổng hợp',
        subjectId,
        subjectCode: 'math',
        parentId: null,
        description: null,
        sortOrder: 4,
      },
      children: [],
      breadcrumb: [],
    });
    const topicHtmlA = renderAt(client, `/learn/math/${nodeD}`, studentA);
    const topicHtmlB = renderAt(client, `/learn/math/${nodeD}`, studentB);
    expect(topicHtmlA).toContain('Đã đạt nền');
    expect(topicHtmlB).not.toContain('Đã đạt nền');
    expect(topicHtmlB).toContain('Cần ôn nền');
  });

  it('navigates Map -> Topic -> Lesson -> Topic/Map consistently across the diamond graph', () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, retryOnMount: false } },
    });
    const mapA = makeDiamondMap({ a: 100, b: 100, c: 50, d: 0 });

    client.setQueryData(curriculumSubjectsQueryKey(studentA.userId), {
      items: [{ id: subjectId, code: 'math', name: 'Toán học', sortOrder: 3 }],
    });
    client.setQueryData(knowledgeMapQueryKey(subjectId, studentA.userId), mapA);

    const detailD: TopicDetailResponse = {
      topic: {
        id: nodeD,
        name: 'Đường tròn tổng hợp',
        subjectId,
        subjectCode: 'math',
        parentId: null,
        description: 'Kết hợp cả đường thẳng và khoảng cách.',
        sortOrder: 4,
      },
      children: [],
      breadcrumb: [],
    };
    client.setQueryData(topicQueryKey(nodeD), detailD);

    const lessonsD: TopicLessonsResponse = {
      items: [
        {
          id: lessonD1,
          topicId: nodeD,
          title: 'Phương trình đường tròn chuẩn',
          lessonType: 'theory',
          sortOrder: 1,
        },
        {
          id: lessonD2,
          topicId: nodeD,
          title: 'Tiếp tuyến đường tròn',
          lessonType: 'practice',
          sortOrder: 2,
        },
      ],
      page: 1,
      pageSize: 50,
      totalItems: 2,
      totalPages: 1,
    };
    client.setQueryData(topicLessonsQueryOptions(nodeD).queryKey, lessonsD);

    const lesson1Body: PublishedLesson = {
      id: lessonD1,
      topicId: nodeD,
      title: 'Phương trình đường tròn chuẩn',
      lessonType: 'theory',
      sortOrder: 1,
      content: 'Nội dung đường tròn.',
    };
    client.setQueryData(
      publishedLessonQueryOptions(lessonD1).queryKey,
      lesson1Body,
    );
    client.setQueryData(
      resourceKeys.list(studentA.userId!, {
        topicId: nodeD,
        page: 1,
        pageSize: 10,
        sort: 'newest',
        savedOnly: false,
      }),
      { items: [], page: 1, pageSize: 10, totalItems: 0, totalPages: 0 },
    );

    // 1. Graph map links to every node in the diamond DAG.
    const mapHtml = renderAt(client, '/learn/math/map', studentA, {
      initialMode: 'graph',
    });
    expect(mapHtml).toContain('4 chuyên đề · 4 liên kết tiên quyết');
    expect(mapHtml).toContain(`href="/learn/math/${nodeD}"`);

    // 2. Topic D shows its two prerequisites (B, C), lessons, and map return link.
    const topicHtml = renderAt(client, `/learn/math/${nodeD}`, studentA);
    expect(topicHtml).toContain('Kiến thức nền tiên quyết');
    expect(topicHtml).toContain(`href="/learn/math/${nodeB}"`);
    expect(topicHtml).toContain(`href="/learn/math/${nodeC}"`);
    expect(topicHtml).toContain(
      `href="/learn/math/${nodeD}/lessons/${lessonD1}"`,
    );
    expect(topicHtml).toContain('href="/learn/math/map"');
    expect(topicHtml).toContain('Chuyên đề này chưa có tài liệu liên quan.');

    // 3. Lesson D1 links back to Topic D, Map, and forward to Lesson D2.
    const lessonHtml = renderAt(
      client,
      `/learn/math/${nodeD}/lessons/${lessonD1}`,
      studentA,
    );
    expect(lessonHtml).toContain('href="/learn/math/map"');
    expect(lessonHtml).toContain(`href="/learn/math/${nodeD}"`);
    expect(lessonHtml).toContain(
      `href="/learn/math/${nodeD}/lessons/${lessonD2}"`,
    );
    expect(lessonHtml).toContain('Bài tiếp theo: Tiếp tuyến đường tròn');
  });

  it('blocks unauthenticated access in production mode and exposes retry when sibling lessons fail', async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, retryOnMount: false } },
    });
    await client.prefetchQuery({
      queryKey: curriculumSubjectsQueryKey(undefined),
      queryFn: () =>
        Promise.reject(new KnowledgeMapRequestError('unauthorized')),
    });
    const unauthHtml = renderAt(client, '/learn/math/map', null, {
      demo: false,
    });
    expect(unauthHtml).toContain('Bạn cần đăng nhập');
    expect(unauthHtml).not.toContain('Đang hiển thị dữ liệu mẫu');

    await client.prefetchQuery({
      queryKey: topicQueryKey(nodeD),
      queryFn: () => Promise.reject(new TopicRequestError('unauthorized')),
    });
    const unauthTopicHtml = renderAt(client, `/learn/math/${nodeD}`, null);
    expect(unauthTopicHtml).toContain('Bạn cần đăng nhập');

    await client.prefetchQuery({
      queryKey: publishedLessonQueryOptions(lessonD1).queryKey,
      queryFn: () => Promise.reject(new LessonRequestError('unauthorized')),
    });
    const unauthLessonHtml = renderAt(
      client,
      `/learn/math/${nodeD}/lessons/${lessonD1}`,
      null,
    );
    expect(unauthLessonHtml).toContain('Bạn cần đăng nhập');

    const lessonClient = new QueryClient({
      defaultOptions: { queries: { retry: false, retryOnMount: false } },
    });
    lessonClient.setQueryData(publishedLessonQueryOptions(lessonD1).queryKey, {
      id: lessonD1,
      topicId: nodeD,
      title: 'Phương trình đường tròn chuẩn',
      lessonType: 'theory',
      sortOrder: 1,
      content: 'Nội dung đường tròn.',
    });
    await lessonClient.prefetchQuery({
      queryKey: topicLessonsQueryOptions(nodeD).queryKey,
      queryFn: () => Promise.reject(new LessonRequestError('unavailable')),
    });
    const errorHtml = renderAt(
      lessonClient,
      `/learn/math/${nodeD}/lessons/${lessonD1}`,
      studentA,
    );
    expect(errorHtml).toContain('Chưa tải được danh sách bài cùng chuyên đề.');
    expect(errorHtml).toContain('Thử lại');
  });
});
