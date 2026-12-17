import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../../app/app-routes';
import { topicQueryOptions } from './topic-api';
import { topicPath, type SubjectCode } from './topic-route';

// A well-formed topic ID that the API does not know.
const missingId = '00000000-0000-4000-8000-0000000018ff';

const problems = {
  404: { title: 'Topic not found', code: 'TOPIC_NOT_FOUND' },
  503: { title: 'Topics unavailable', code: 'TOPICS_UNAVAILABLE' },
} as const;

/**
 * Simulates opening a deep link directly: the app starts on the URL with the
 * topic query already settled. Server rendering does not run queries, so the
 * cache is seeded with the page's own query options (same key and fetcher)
 * against a stubbed API.
 */
async function openDeepLink(subjectCode: SubjectCode, apiStatus: 404 | 503) {
  const fetchMock = vi.fn(async () =>
    Response.json(
      { ...problems[apiStatus], status: apiStatus, requestId: 'req-test' },
      {
        status: apiStatus,
        headers: { 'Content-Type': 'application/problem+json' },
      },
    ),
  );
  vi.stubGlobal('fetch', fetchMock);
  const client = new QueryClient({
    defaultOptions: { queries: { retryOnMount: false } },
  });
  await client.prefetchQuery({
    ...topicQueryOptions(missingId, async () => 'test-token'),
    retry: false,
  });
  const html = renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[topicPath(subjectCode, missingId)]}>
        <AppRoutes
          useDemoPages={false}
          accountOverride={null}
          hasAccountOverride
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { html, fetchMock };
}

describe('T018.4 topic deep link', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('shows not found when a deep link points to a missing topic', async () => {
    const { html, fetchMock } = await openDeepLink('math', 404);
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/v1/topics/${missingId}`,
      expect.objectContaining({
        headers: { Authorization: 'Bearer test-token' },
      }),
    );
    expect(html).toContain('Không tìm thấy chuyên đề');
    expect(html).not.toContain('data-topic-id');
    expect(html).not.toContain('Thử lại');
  });

  it('keeps a retryable error, not not-found, when the API is down', async () => {
    const { html } = await openDeepLink('sci', 503);
    expect(html).toContain('Không tải được chuyên đề');
    expect(html).toContain('Thử lại');
    expect(html).not.toContain('Không tìm thấy chuyên đề');
  });
});
