import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type {
  ResourceSearchQuery,
  ResourceSearchResponse,
} from '@vact/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { AccountProvider } from '../auth/account-context';
import { LibraryPage } from '../workspace/library-page';
import { libraryDocuments } from '../workspace/prototype-data';
import { resourceKeys } from './resource-api';

const userId = '00000000-0000-4000-8000-000000003001';
const subjectId = '00000000-0000-4000-8000-000000003011';
const defaultFilters: ResourceSearchQuery = {
  savedOnly: false,
  page: 1,
  pageSize: 20,
};
const emptyPage: ResourceSearchResponse = {
  items: [],
  page: 1,
  pageSize: 20,
  totalItems: 0,
  totalPages: 0,
};
const client = () =>
  // SSR renders the cached state as-is; a mount must not refetch it.
  new QueryClient({
    defaultOptions: { queries: { retry: false, retryOnMount: false } },
  });

function renderLibrary(queryClient: QueryClient, search = '') {
  return renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <AccountProvider
        hasOverride
        override={{ userId, profileStatus: 'success', retryProfile: () => {} }}
      >
        <MemoryRouter initialEntries={[`/library${search}`]}>
          <LibraryPage demo={false} />
        </MemoryRouter>
      </AccountProvider>
    </QueryClientProvider>,
  );
}

describe('T020.6 library', () => {
  it('hydrates filters from the URL and renders metadata and bookmark states', () => {
    const queryClient = client();
    queryClient.setQueryData(['subjects'], {
      items: [{ id: subjectId, name: 'Toán', code: 'math', sortOrder: 1 }],
    });
    queryClient.setQueryData<ResourceSearchResponse>(
      resourceKeys.list(userId, {
        ...defaultFilters,
        q: 'hinh hoc',
        subjectId,
        sort: 'title',
      }),
      {
        ...emptyPage,
        totalItems: 24,
        totalPages: 2,
        items: [
          {
            id: '00000000-0000-4000-8000-000000003021',
            title: 'Đề cương Hình học',
            description: 'Công thức và bài tập.',
            resourceType: 'document',
            fileType: 'application/pdf',
            fileSize: 10240,
            createdAt: '2026-12-18T07:00:00Z',
            bookmarked: true,
          },
          {
            id: '00000000-0000-4000-8000-000000003022',
            title: 'Bài tập trực tuyến',
            description: null,
            resourceType: 'link',
            fileType: null,
            fileSize: null,
            createdAt: '2026-12-18T07:00:00Z',
            bookmarked: false,
          },
        ],
      },
    );
    const html = renderLibrary(
      queryClient,
      `?q=hinh+hoc&subjectId=${subjectId}&sort=title`,
    );
    expect(html).toContain('Công thức và bài tập.');
    expect(html).toContain('10 KB');
    expect(html).toContain(
      'aria-label="Lưu: Đề cương Hình học" aria-pressed="true"',
    );
    expect(html).toContain(
      'aria-label="Lưu: Bài tập trực tuyến" aria-pressed="false"',
    );
    expect(html).toContain('aria-label="Xem trước: Đề cương Hình học"');
    expect(html).toMatch(
      /<a [^>]*rel="noopener noreferrer"[^>]*target="_blank"/,
    );
    expect(html).toContain('Trang 1/2');
  });

  it('renders the empty state for an empty saved-only page', () => {
    const queryClient = client();
    queryClient.setQueryData(
      resourceKeys.list(userId, { ...defaultFilters, savedOnly: true }),
      emptyPage,
    );
    expect(renderLibrary(queryClient, '?savedOnly=true')).toContain(
      'Chưa có tài liệu phù hợp.',
    );
  });

  it('shows an error with a retry control', async () => {
    const queryClient = client();
    await queryClient
      .fetchQuery({
        queryKey: resourceKeys.list(userId, defaultFilters),
        queryFn: () => Promise.reject(new Error('Offline')),
      })
      .catch(() => {});
    const html = renderLibrary(queryClient);
    expect(html).toContain('role="alert"');
    expect(html).toContain('Không tải được danh sách tài liệu.');
    expect(html).toContain('Thử lại');
  });

  it('keeps the demo list and PDF excerpt without a signed-in account', () => {
    const first = libraryDocuments[0];
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={[`/library?doc=${first.id}`]}>
        <LibraryPage demo />
      </MemoryRouter>,
    );
    expect(html).toContain(first.title);
    // Static markup escapes the ampersand in the demo heading.
    expect(html).toContain(first.previewPages[0].heading.replace('&', '&amp;'));
    expect(html).toContain('Mở bản xem trước');
    expect(html).not.toContain('Đăng nhập để xem');
  });
});
