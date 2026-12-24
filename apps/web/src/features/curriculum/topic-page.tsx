import { useQuery } from '@tanstack/react-query';
import type { TopicDetailResponse } from '@vact/contracts';
import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { TopicLessons } from '../content/topic-lessons';
import { EmptyPage, PageHeader } from '../workspace/workspace';
import { TopicPrerequisitesSection } from './prerequisite-list';
import { TopicRelatedResources } from './topic-related-resources';
import {
  topicFailureKind,
  topicQueryOptions,
  type TopicFailure,
} from './topic-api';
import {
  knowledgeMapPath,
  parseTopicRoute,
  topicPath,
  type SubjectCode,
} from './topic-route';

const subjectNames = {
  vi: 'Tiếng Việt',
  en: 'Tiếng Anh',
  math: 'Toán học',
  sci: 'Tư duy khoa học',
} as const;

function NotFound() {
  return (
    <EmptyPage title="Không tìm thấy chuyên đề">
      Địa chỉ chuyên đề không hợp lệ hoặc chuyên đề chưa được công bố. Kiểm tra
      lại liên kết hoặc quay về trang học tập.
    </EmptyPage>
  );
}

/** Route target for /learn/:subjectCode/:topicId. */
export function TopicPage() {
  const route = parseTopicRoute(useParams());
  const topic = useQuery({
    ...topicQueryOptions(route?.topicId ?? ''),
    enabled: route !== null,
  });

  if (!route) return <NotFound />;
  // Keep showing loaded data when a background refetch fails.
  const data = topic.data;
  // The URL's subject must match the topic's subject.
  if (data && data.topic.subjectCode !== route.subjectCode) {
    return <NotFound />;
  }
  const failure = !data && topic.isError ? topicFailureKind(topic.error) : null;
  if (failure === 'not-found') return <NotFound />;

  return (
    <TopicView
      subjectCode={route.subjectCode}
      topicId={route.topicId}
      state={
        data
          ? { kind: 'success', data }
          : failure
            ? { kind: failure }
            : { kind: 'loading' }
      }
      retrying={topic.isFetching}
      onRetry={() => void topic.refetch()}
      lessons={
        data ? (
          <TopicLessons
            subjectCode={route.subjectCode}
            topicId={route.topicId}
          />
        ) : null
      }
      prerequisites={
        data ? (
          <TopicPrerequisitesSection
            subjectCode={route.subjectCode}
            subjectId={data.topic.subjectId}
            topicId={route.topicId}
          />
        ) : null
      }
      resources={data ? <TopicRelatedResources topicId={route.topicId} /> : null}
    />
  );
}

export type TopicViewState =
  | { kind: 'loading' }
  | { kind: Exclude<TopicFailure, 'not-found'> }
  | { kind: 'success'; data: TopicDetailResponse };

export function TopicView({
  subjectCode,
  topicId,
  state,
  retrying = false,
  onRetry,
  lessons,
  prerequisites,
  resources,
}: {
  subjectCode: SubjectCode;
  topicId: string;
  state: TopicViewState;
  retrying?: boolean;
  onRetry?: () => void;
  /** Lesson list for the success state; kept out so the view stays pure. */
  lessons?: ReactNode;
  /** Foundation prerequisites panel; kept out so the view stays pure. */
  prerequisites?: ReactNode;
  /** Related resources panel; kept out so the view stays pure. */
  resources?: ReactNode;
}) {
  const subjectName = subjectNames[subjectCode];
  const backLink = (
    <Link className="text-link" to={`/learn/${subjectCode}`}>
      Về danh sách chuyên đề {subjectName}
    </Link>
  );

  if (state.kind !== 'success') {
    return (
      <div
        className="page"
        data-topic-id={topicId}
        aria-busy={state.kind === 'loading'}
      >
        <PageHeader title="Chuyên đề" description={subjectName} />
        <section className="card">
          {state.kind === 'loading' && <p role="status">Đang tải chuyên đề…</p>}
          {state.kind === 'unauthorized' && (
            <>
              <p role="status">Bạn cần đăng nhập để xem chuyên đề này.</p>
              <Link className="button primary" to="/login">
                Đăng nhập
              </Link>
            </>
          )}
          {state.kind === 'unavailable' && (
            <>
              <p role="alert">
                Không tải được chuyên đề lúc này. Kiểm tra kết nối mạng rồi thử
                lại.
              </p>
              <div className="row wrap">
                <button
                  type="button"
                  className="button primary"
                  disabled={retrying}
                  onClick={onRetry}
                >
                  {retrying ? 'Đang thử lại…' : 'Thử lại'}
                </button>
                {backLink}
              </div>
            </>
          )}
        </section>
      </div>
    );
  }

  const { topic, children, breadcrumb } = state.data;
  return (
    <div className="page learn-page" data-topic-id={topicId}>
      <header className="topic-compact-header">
        <div className="topic-compact-main">
          <nav aria-label="Đường dẫn chuyên đề">
            <ol className="breadcrumb">
              <li>
                <Link to={`/learn/${subjectCode}`}>{subjectName}</Link>
              </li>
              {breadcrumb.map((item) => (
                <li key={item.id}>
                  <Link to={topicPath(subjectCode, item.id)}>{item.name}</Link>
                </li>
              ))}
              <li aria-current="page">{topic.name}</li>
            </ol>
          </nav>
          <h1>{topic.name}</h1>
          <p className="muted small">{topic.description ?? subjectName}</p>
        </div>
        <Link className="button small" to={knowledgeMapPath(subjectCode)}>
          Bản đồ kiến thức
        </Link>
      </header>

      <div className="topic-detail-grid">
        <div className="topic-detail-main stack">{lessons}</div>
        <aside className="topic-detail-aside stack">
          {prerequisites}
          {resources}
          <section className="card" aria-labelledby="topic-children-heading">
            <h2 id="topic-children-heading">Chuyên đề con</h2>
            {children.length === 0 ? (
              <p className="muted small">Chuyên đề này chưa có chuyên đề con.</p>
            ) : (
              <ul>
                {children.map((child) => (
                  <li key={child.id}>
                    <Link to={topicPath(subjectCode, child.id)}>
                      {child.name}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {backLink}
          </section>
        </aside>
      </div>
    </div>
  );
}
