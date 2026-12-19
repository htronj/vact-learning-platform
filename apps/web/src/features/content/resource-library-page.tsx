import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  resourceIdParamsSchema,
  resourceSearchQuerySchema,
  type ResourceSummary,
} from '@vact/contracts';
import { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { ErrorBoundary, SectionError } from '../../components/error-boundary';
import { Icon } from '../../components/icon';
import { PdfViewer } from '../../components/pdf-viewer';
import { useAccount } from '../auth/account-context';
import { Modal, PageHeader, Symbol } from '../workspace/workspace';
import {
  changeResourceBookmark,
  fetchResourceAccess,
  libraryPageSize,
  librarySubjectsOptions,
  resourceErrorMessage,
  resourceKeys,
  resourceListOptions,
} from './resource-api';

const typeLabels: Record<ResourceSummary['resourceType'], string> = {
  document: 'Tài liệu',
  image: 'Hình ảnh',
  video: 'Video',
  link: 'Liên kết',
};

const sizeFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });

function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${sizeFormat.format(bytes / 1024)} KB`;
  return `${sizeFormat.format(bytes / 1024 ** 2)} MB`;
}

function RetryError({
  message,
  retry,
}: {
  message: string;
  retry: () => void;
}) {
  return (
    <div className="stack" role="alert">
      <p>{message}</p>
      <button type="button" className="button" onClick={retry}>
        Thử lại
      </button>
    </div>
  );
}

export function ResourceLibraryPage() {
  const account = useAccount();
  const { pathname, search } = useLocation();
  return (
    <div className="page">
      <PageHeader
        title="Thư viện tài liệu"
        description="Tìm công thức, tài liệu tóm tắt và chuyên đề ôn tập."
      />
      {account === undefined ? (
        <p role="status">Đang kiểm tra phiên đăng nhập…</p>
      ) : account?.userId ? (
        <ResourceLibrary key={account.userId} userId={account.userId} />
      ) : (
        <section className="card stack">
          <p>Đăng nhập để xem và lưu tài liệu.</p>
          <Link
            className="button primary"
            to="/login"
            state={{ from: pathname + search }}
          >
            Đăng nhập
          </Link>
        </section>
      )}
    </div>
  );
}

function ResourceLibrary({ userId }: { userId: string }) {
  const [params, setParams] = useSearchParams();
  const { pathname } = useLocation();
  const queryClient = useQueryClient();
  const fields = resourceSearchQuerySchema.shape;
  const q = (params.get('q') ?? '').replaceAll('\u0000', '').slice(0, 200);
  const [debouncedQuery, setDebouncedQuery] = useState(q.trim());
  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedQuery(q.trim()), 300);
    return () => window.clearTimeout(timeout);
  }, [q]);

  const subjectId = fields.subjectId.safeParse(
    params.get('subjectId') ?? undefined,
  ).data;
  const type = fields.type.safeParse(params.get('type') ?? undefined).data;
  const sort = fields.sort.safeParse(params.get('sort') ?? undefined).data;
  const savedOnly = params.get('savedOnly') === 'true';
  const page = fields.page.safeParse(params.get('page') ?? undefined).data ?? 1;
  const linkId = params.get('open');
  const searching = q.trim() !== debouncedQuery;

  const subjects = useQuery({
    ...librarySubjectsOptions(),
    enabled: linkId === null,
  });
  const resources = useQuery({
    ...resourceListOptions(userId, {
      q: debouncedQuery || undefined,
      subjectId,
      type,
      sort,
      savedOnly,
      page,
      pageSize: libraryPageSize,
    }),
    enabled: !searching && linkId === null,
  });
  const bookmark = useMutation({
    mutationFn: ({ id, saved }: { id: string; saved: boolean }) =>
      changeResourceBookmark(id, saved),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: resourceKeys.lists(userId) }),
  });
  const download = useMutation({
    mutationFn: async (id: string) => {
      const access = await fetchResourceAccess(id, 'download');
      if (access.kind !== 'file') throw new Error('Expected a file');
      window.location.assign(storageUrl(access.url).href);
    },
  });
  const [preview, setPreview] = useState<ResourceSummary | null>(null);

  function updateFilter(key: string, value: string, replace = false) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.delete('page');
    setParams(next, { replace });
  }

  if (linkId !== null) {
    const id = resourceIdParamsSchema.safeParse({ id: linkId }).data?.id;
    return id ? (
      <ExternalResource key={id} id={id} />
    ) : (
      <p role="alert">Liên kết tài liệu không hợp lệ.</p>
    );
  }

  return (
    <section
      className="card stack library-results"
      aria-label="Tìm kiếm tài liệu"
    >
      <label className="search">
        <Icon name="search" />
        <input
          type="search"
          aria-label="Tìm tài liệu"
          placeholder="Tìm tài liệu, công thức, chuyên đề…"
          maxLength={200}
          value={q}
          onChange={(event) => updateFilter('q', event.target.value, true)}
        />
      </label>
      <div className="row wrap library-controls">
        <select
          aria-label="Lọc theo phần thi"
          value={subjectId ?? ''}
          disabled={!subjects.data}
          onChange={(event) => updateFilter('subjectId', event.target.value)}
        >
          <option value="">Tất cả phần thi</option>
          {subjects.data?.items.map((subject) => (
            <option key={subject.id} value={subject.id}>
              {subject.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Lọc theo loại tài liệu"
          value={type ?? ''}
          onChange={(event) => updateFilter('type', event.target.value)}
        >
          <option value="">Tất cả loại tài liệu</option>
          {Object.entries(typeLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <select
          aria-label="Sắp xếp tài liệu"
          value={sort ?? (q.trim() ? 'relevance' : 'newest')}
          onChange={(event) => updateFilter('sort', event.target.value)}
        >
          <option value="newest">Mới nhất</option>
          <option value="relevance">Liên quan</option>
          <option value="title">Tên</option>
        </select>
        <button
          type="button"
          className="button"
          aria-pressed={savedOnly}
          onClick={() => updateFilter('savedOnly', savedOnly ? '' : 'true')}
        >
          <Icon name="bookmark" /> Đã lưu
        </button>
        {(q || subjectId || type || sort || savedOnly) && (
          <button
            type="button"
            className="button"
            onClick={() => setParams({})}
          >
            Đặt lại bộ lọc
          </button>
        )}
      </div>
      {subjects.isError && (
        <RetryError
          message="Không tải được danh sách phần thi."
          retry={() => void subjects.refetch()}
        />
      )}
      {bookmark.isError && (
        <p role="alert" className="form-alert">
          {resourceErrorMessage(
            bookmark.error,
            'Không cập nhật được mục đã lưu. Hãy thử lại.',
          )}
        </p>
      )}
      {download.isError && (
        <p role="alert" className="form-alert">
          {resourceErrorMessage(
            download.error,
            'Không tải được tài liệu. Hãy thử lại.',
          )}
        </p>
      )}
      <div className="stack" aria-busy={searching || resources.isPending}>
        <div className="between wrap">
          <h2>Kết quả tìm kiếm</h2>
          {!searching && resources.data && (
            <span className="muted" role="status">
              {resources.data.totalItems} tài liệu
            </span>
          )}
        </div>
        {searching || resources.isPending ? (
          <p role="status">Đang tải tài liệu…</p>
        ) : resources.isError ? (
          <RetryError
            message={resourceErrorMessage(
              resources.error,
              'Không tải được danh sách tài liệu.',
            )}
            retry={() => void resources.refetch()}
          />
        ) : (
          <>
            {resources.data.items.length === 0 ? (
              <p className="muted">Chưa có tài liệu phù hợp.</p>
            ) : (
              <ul className="library-items">
                {resources.data.items.map((item) => {
                  const pdf = item.fileType === 'application/pdf';
                  const saved =
                    bookmark.isPending && bookmark.variables.id === item.id
                      ? bookmark.variables.saved
                      : item.bookmarked;
                  return (
                    <li key={item.id} className="library-item">
                      <Symbol icon="fileText" />
                      <div className="library-item-content">
                        <div className="row wrap">
                          <h3>{item.title}</h3>
                          <span className="badge primary">
                            {pdf ? 'PDF' : typeLabels[item.resourceType]}
                          </span>
                          {item.fileSize !== null && (
                            <small className="muted">
                              {fileSize(item.fileSize)}
                            </small>
                          )}
                        </div>
                        {item.description && (
                          <p className="muted">{item.description}</p>
                        )}
                        <div className="row wrap library-controls">
                          {pdf && (
                            <button
                              type="button"
                              className="button small"
                              onClick={() => setPreview(item)}
                              aria-label={`Xem trước: ${item.title}`}
                            >
                              Xem trước
                            </button>
                          )}
                          {item.fileType !== null ? (
                            <button
                              type="button"
                              className="button small"
                              disabled={download.isPending}
                              onClick={() => download.mutate(item.id)}
                              aria-label={`Tải về: ${item.title}`}
                            >
                              {download.isPending &&
                              download.variables === item.id
                                ? 'Đang chuẩn bị…'
                                : 'Tải về'}
                            </button>
                          ) : (
                            <Link
                              className="button small"
                              to={{
                                pathname,
                                search: `?open=${encodeURIComponent(item.id)}`,
                              }}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Mở liên kết: ${item.title}`}
                            >
                              Mở liên kết
                            </Link>
                          )}
                          <button
                            type="button"
                            className="button small"
                            aria-label={`Lưu: ${item.title}`}
                            aria-pressed={saved}
                            disabled={bookmark.isPending}
                            onClick={() =>
                              bookmark.mutate({ id: item.id, saved: !saved })
                            }
                          >
                            <Icon name="bookmark" /> {saved ? 'Đã lưu' : 'Lưu'}
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            {page > resources.data.totalPages && page > 1 ? (
              <button
                type="button"
                className="button"
                onClick={() => updateFilter('page', '')}
              >
                Về trang đầu
              </button>
            ) : (
              resources.data.totalPages > 1 && (
                <nav
                  className="row wrap library-controls"
                  aria-label="Phân trang tài liệu"
                >
                  <button
                    type="button"
                    className="button small"
                    disabled={page === 1}
                    onClick={() =>
                      updateFilter('page', page === 2 ? '' : String(page - 1))
                    }
                  >
                    Trang trước
                  </button>
                  <span className="muted">
                    Trang {page}/{resources.data.totalPages}
                  </span>
                  <button
                    type="button"
                    className="button small"
                    disabled={page >= resources.data.totalPages}
                    onClick={() => updateFilter('page', String(page + 1))}
                  >
                    Trang sau
                  </button>
                </nav>
              )
            )}
          </>
        )}
      </div>
      {preview && (
        <PdfPreview
          userId={userId}
          item={preview}
          onClose={() => setPreview(null)}
        />
      )}
    </section>
  );
}

function storageUrl(value: string) {
  const url = new URL(value);
  const configured = import.meta.env.VITE_SUPABASE_URL?.trim();
  const local = ['127.0.0.1', 'localhost'].includes(url.hostname);
  // Only open URLs on the configured Supabase origin, and plain HTTP only
  // for a local stack. The server already checks the signed path.
  if (
    !configured ||
    url.origin !== new URL(configured).origin ||
    (url.protocol !== 'https:' && !(local && url.protocol === 'http:'))
  ) {
    throw new Error('Expected the Supabase Storage origin');
  }
  return url;
}

function PdfPreview({
  userId,
  item,
  onClose,
}: {
  userId: string;
  item: ResourceSummary;
  onClose: () => void;
}) {
  const [retryCount, setRetryCount] = useState(0);
  const preview = useQuery({
    queryKey: ['library-preview', userId, item.id],
    queryFn: async ({ signal }) => {
      const access = await fetchResourceAccess(item.id, 'preview', signal);
      if (access.kind !== 'file' || access.fileType !== 'application/pdf') {
        throw new Error('Expected a PDF');
      }
      return storageUrl(access.url).href;
    },
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  function retryPreview() {
    setRetryCount((count) => count + 1);
    void preview.refetch();
  }

  return (
    <Modal title={item.title} onClose={onClose}>
      <div className="library-pdf">
        {preview.isPending || preview.isFetching ? (
          <p role="status">Đang mở bản xem trước…</p>
        ) : preview.isError ? (
          <RetryError
            message={resourceErrorMessage(
              preview.error,
              'Không mở được bản xem trước.',
            )}
            retry={retryPreview}
          />
        ) : (
          <>
            <a
              className="text-link"
              href={preview.data}
              target="_blank"
              rel="noopener noreferrer"
            >
              Mở PDF trong thẻ mới
            </a>
            <ErrorBoundary resetKey={preview.data} fallback={SectionError}>
              <PdfViewer
                key={retryCount}
                url={preview.data}
                title={item.title}
                onRetry={retryPreview}
                focusOnReady={retryCount > 0}
              />
            </ErrorBoundary>
          </>
        )}
      </div>
    </Modal>
  );
}

// Resolve external URLs only after authorization in the tab opened by the link.
function ExternalResource({ id }: { id: string }) {
  const access = useQuery({
    queryKey: ['library-external-link', id],
    queryFn: async ({ signal }) => {
      const result = await fetchResourceAccess(id, 'download', signal);
      if (result.kind !== 'link') throw new Error('Expected an external link');
      return result.url;
    },
    gcTime: 0,
    retry: false,
  });
  useEffect(() => {
    if (access.data) window.location.replace(access.data);
  }, [access.data]);
  return access.isError ? (
    <RetryError
      message={resourceErrorMessage(
        access.error,
        'Không mở được liên kết tài liệu.',
      )}
      retry={() => void access.refetch()}
    />
  ) : (
    <p role="status">Đang mở liên kết tài liệu…</p>
  );
}
