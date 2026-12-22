import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Icon } from '../../components/icon';
import { useAccount } from '../auth/account-context';
import { resourceErrorMessage, resourceListOptions } from '../content/resource-api';

const resourceTypeLabels: Record<string, string> = {
  document: 'Tài liệu',
  image: 'Hình ảnh',
  video: 'Video',
  link: 'Liên kết',
};

/**
 * Displays published resources linked to a topic (T078.6), with clear loading,
 * error/retry, and empty states.
 */
export function TopicRelatedResources({ topicId }: { topicId: string }) {
  const userId = useAccount()?.userId;
  const resources = useQuery({
    ...resourceListOptions(userId ?? '', {
      topicId,
      page: 1,
      pageSize: 10,
      sort: 'newest',
      savedOnly: false,
    }),
    enabled: Boolean(userId),
  });

  if (!userId) return null;

  return (
    <section className="card" aria-labelledby="topic-resources-heading">
      <div className="between wrap">
        <h2 id="topic-resources-heading">Tài liệu liên quan</h2>
        <Link className="text-link small" to="/library">
          <Icon name="library" size={16} />
          Mở thư viện tài liệu
        </Link>
      </div>

      {resources.isPending ? (
        <p className="muted" role="status">
          Đang tải tài liệu liên quan…
        </p>
      ) : resources.isError && !resources.data ? (
        <div className="stack" role="status">
          <p className="muted">
            {resourceErrorMessage(
              resources.error,
              'Không tải được tài liệu liên quan lúc này.',
            )}
          </p>
          <div>
            <button
              type="button"
              className="button small"
              disabled={resources.isFetching}
              onClick={() => void resources.refetch()}
            >
              Thử lại
            </button>
          </div>
        </div>
      ) : resources.data.items.length === 0 ? (
        <p className="muted">Chuyên đề này chưa có tài liệu liên quan.</p>
      ) : (
        <ul className="topic-resource-list">
          {resources.data.items.map((item) => (
            <li key={item.id} className="topic-resource-row">
              <div className="topic-resource-info">
                <strong>{item.title}</strong>
                {item.description && (
                  <p className="muted small">{item.description}</p>
                )}
              </div>
              <div className="row wrap">
                <span className="badge">
                  <Icon name="fileText" size={14} />
                  {item.fileType === 'application/pdf'
                    ? 'PDF'
                    : (resourceTypeLabels[item.resourceType] ??
                      item.resourceType)}
                </span>
                <Link
                  className="button small"
                  to={`/library?q=${encodeURIComponent(item.title)}`}
                >
                  Xem trong thư viện
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
      {resources.data &&
        resources.data.totalItems > resources.data.items.length && (
          <p className="muted small">
            Đang hiển thị {resources.data.items.length}/
            {resources.data.totalItems} tài liệu liên quan.
          </p>
        )}
    </section>
  );
}
