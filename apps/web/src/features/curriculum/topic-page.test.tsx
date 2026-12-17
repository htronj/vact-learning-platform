import type { TopicDetailResponse } from '@vact/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fetchTopicDetail,
  topicQueryKey,
  TopicRequestError,
} from './topic-api';
import { TopicPage, TopicView, type TopicViewState } from './topic-page';

const root = '00000000-0000-4000-8000-000000001701';
const branch = '00000000-0000-4000-8000-000000001702';
const leaf = '00000000-0000-4000-8000-000000001709';

const detail = (
  children: TopicDetailResponse['children'],
): TopicDetailResponse => ({
  topic: {
    id: branch,
    name: 'Phương trình đường thẳng',
    subjectId: '00000000-0000-4000-8000-000000000103',
    subjectCode: 'math',
    parentId: root,
    description: null,
    sortOrder: 1,
  },
  children,
  breadcrumb: [{ id: root, name: 'Hình học tọa độ Oxy' }],
});

const render = (state: TopicViewState) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <TopicView subjectCode="math" topicId={branch} state={state} />
    </MemoryRouter>,
  );

describe('T018.3 topic view states', () => {
  it('shows a loading status', () => {
    const html = render({ kind: 'loading' });
    expect(html).toContain('role="status"');
    expect(html).toContain('Đang tải chuyên đề');
    expect(html).toContain('aria-busy="true"');
  });

  it('shows a friendly error with retry when the API is down', () => {
    const html = render({ kind: 'unavailable' });
    expect(html).toContain('role="alert"');
    expect(html).toContain('Không tải được chuyên đề');
    expect(html).toContain('Thử lại');
    expect(html).toContain('href="/learn/math"');
  });

  it('asks the user to sign in when there is no session', () => {
    const html = render({ kind: 'unauthorized' });
    expect(html).toContain('role="status"');
    expect(html).toContain('Bạn cần đăng nhập');
    expect(html).toContain('href="/login"');
  });

  it('shows the empty state when the topic has no children', () => {
    const html = render({ kind: 'success', data: detail([]) });
    expect(html).toContain('Phương trình đường thẳng');
    expect(html).toContain('Chuyên đề này chưa có chuyên đề con');
  });

  it('shows the breadcrumb and child topics on success', () => {
    const html = render({
      kind: 'success',
      data: detail([{ id: leaf, name: 'Khoảng cách', sortOrder: 1 }]),
    });
    expect(html).toContain('aria-label="Đường dẫn chuyên đề"');
    expect(html).toContain(`href="/learn/math/${root}"`);
    expect(html).toContain('aria-current="page"');
    expect(html).toContain(`href="/learn/math/${leaf}"`);
    expect(html).toContain('Khoảng cách');
  });
});

describe('fetchTopicDetail', () => {
  afterEach(() => vi.unstubAllGlobals());

  const token = async (): Promise<string | undefined> => 'token';
  const signal = new AbortController().signal;

  const failure = async (
    reply: () => Response | Promise<Response>,
    getToken = token,
  ) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => reply()),
    );
    const error = await fetchTopicDetail(branch, signal, getToken).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(TopicRequestError);
    return (error as TopicRequestError).kind;
  };

  it('returns parsed data and sends the bearer token', async () => {
    const fetchMock = vi.fn(async () => Response.json(detail([])));
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      fetchTopicDetail(branch, signal, token),
    ).resolves.toMatchObject({
      topic: { id: branch },
    });
    expect(fetchMock).toHaveBeenCalledWith(`/api/v1/topics/${branch}`, {
      headers: { Authorization: 'Bearer token' },
      signal,
    });
  });

  it('maps API failures to UI states', async () => {
    expect(await failure(() => new Response(null, { status: 404 }))).toBe(
      'not-found',
    );
    expect(await failure(() => new Response(null, { status: 400 }))).toBe(
      'not-found',
    );
    expect(await failure(() => new Response(null, { status: 401 }))).toBe(
      'unauthorized',
    );
    expect(await failure(() => new Response(null, { status: 503 }))).toBe(
      'unavailable',
    );
    expect(await failure(() => Response.json({ unexpected: true }))).toBe(
      'unavailable',
    );
    expect(
      await failure(() => {
        throw new TypeError('Failed to fetch');
      }),
    ).toBe('unavailable');
    expect(
      await failure(
        () => Response.json(detail([])),
        async () => undefined,
      ),
    ).toBe('unauthorized');
  });
});

describe('T018.3 TopicPage in the topic route', () => {
  async function renderRoute(
    path: string,
    seed?: (client: QueryClient) => Promise<unknown>,
  ) {
    const client = new QueryClient({
      // Render the stored result instead of refetching on mount.
      defaultOptions: { queries: { retry: false, retryOnMount: false } },
    });
    await seed?.(client);
    return renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="learn/:subjectCode/:topicId" element={<TopicPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  }
  const failWith = (kind: TopicRequestError['kind']) => (client: QueryClient) =>
    client.prefetchQuery({
      queryKey: topicQueryKey(branch),
      queryFn: () => Promise.reject(new TopicRequestError(kind)),
    });
  const succeed = (data: TopicDetailResponse) => async (client: QueryClient) =>
    client.setQueryData(topicQueryKey(branch), data);
  const path = `/learn/math/${branch}`;

  it('shows loading before data arrives', async () => {
    expect(await renderRoute(path)).toContain('Đang tải chuyên đề');
  });

  it('shows the error screen when the API is unreachable', async () => {
    const html = await renderRoute(path, failWith('unavailable'));
    expect(html).toContain('Không tải được chuyên đề');
    expect(html).toContain('Thử lại');
  });

  it('shows not found for a missing or hidden topic', async () => {
    expect(await renderRoute(path, failWith('not-found'))).toContain(
      'Không tìm thấy chuyên đề',
    );
  });

  it('shows the empty and success states', async () => {
    expect(await renderRoute(path, succeed(detail([])))).toContain(
      'Chuyên đề này chưa có chuyên đề con',
    );
    expect(
      await renderRoute(
        path,
        succeed(detail([{ id: leaf, name: 'Khoảng cách', sortOrder: 1 }])),
      ),
    ).toContain('Khoảng cách');
  });

  it('treats a topic under another subject in the URL as not found', async () => {
    expect(
      await renderRoute(`/learn/vi/${branch}`, succeed(detail([]))),
    ).toContain('Không tìm thấy chuyên đề');
  });
});
