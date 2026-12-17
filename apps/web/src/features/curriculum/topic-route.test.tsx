import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { AppRoutes } from '../../app/app-routes';
import { LearnPage } from '../workspace/learn-page';
import { parseTopicRoute, topicPath } from './topic-route';

const topicId = '00000000-0000-4000-8000-000000001702';

function renderApp(path: string) {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes
          useDemoPages={false}
          accountOverride={null}
          hasAccountOverride
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function renderDemo(path: string) {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="learn/:subjectCode?" element={<LearnPage />} />
          <Route path="learn/:subjectCode/:topicId" element={<LearnPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('T018.1 topic route', () => {
  it('parses a subject code and topic UUID', () => {
    expect(parseTopicRoute({ subjectCode: 'math', topicId })).toEqual({
      subjectCode: 'math',
      topicId,
    });
    expect(topicPath('math', topicId)).toBe(`/learn/math/${topicId}`);
  });

  it('rejects unknown subjects and malformed topic IDs', () => {
    expect(parseTopicRoute({ subjectCode: 'bio', topicId })).toBeNull();
    expect(
      parseTopicRoute({ subjectCode: 'math', topicId: 'not-a-uuid' }),
    ).toBeNull();
    expect(parseTopicRoute({ subjectCode: 'math' })).toBeNull();
    expect(
      parseTopicRoute({
        subjectCode: 'math',
        topicId: '00000000-0000-0000-0000-000000000001',
      }),
    ).not.toBeNull();
  });

  it('opens a topic URL directly on the topic page', () => {
    const html = renderApp(topicPath('math', topicId));
    expect(html).toContain(`data-topic-id="${topicId}"`);
    expect(html).toContain('Toán học');
    expect(html).not.toContain('Không tìm thấy');
  });

  it('shows not found for an invalid topic URL', () => {
    const html = renderApp('/learn/math/khong-ton-tai');
    expect(html).toContain('Không tìm thấy chuyên đề');
    expect(html).not.toContain('data-topic-id');
  });

  it('keeps the subject page on /learn/:subjectCode', () => {
    expect(renderApp('/learn/math')).toContain('Học theo chuyên đề');
  });

  it('demo learn page opens a known topic and rejects unknown ones', () => {
    expect(renderDemo('/learn/math/duong-tron')).toContain(
      'Phương trình đường tròn',
    );
    expect(renderDemo('/learn/math/khong-ton-tai')).toContain(
      'Không tìm thấy chuyên đề',
    );
    expect(renderDemo('/learn/bio')).toContain('Không tìm thấy chuyên đề');
    expect(renderDemo(topicPath('math', topicId))).toContain(
      `data-topic-id="${topicId}"`,
    );
  });
});
