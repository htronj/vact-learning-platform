import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { useAccount } from '../auth/account-context';
import { topicQueryOptions } from '../curriculum/topic-api';
import {
  knowledgeMapPath,
  parseLessonRoute,
  topicPath,
} from '../curriculum/topic-route';
import { EmptyPage, PageHeader } from '../workspace/workspace';
import { publishedLessonQueryOptions } from './learner-lesson-api';
import { lessonFailureKind } from './lesson-api';
import { LessonArticle } from './lesson-article';
import { LessonCompletion } from './lesson-completion';
import { LessonRelatedNavigation } from './lesson-related-nav';

function NotFound() {
  return (
    <EmptyPage title="Không tìm thấy bài giảng">
      Bài giảng không tồn tại hoặc chưa được công bố. Kiểm tra lại liên kết hoặc
      quay về trang học tập.
    </EmptyPage>
  );
}

/** Route target for /learn/:subjectCode/:topicId/lessons/:lessonId. */
export function LessonPage() {
  const userId = useAccount()?.userId;
  const route = parseLessonRoute(useParams());
  const lesson = useQuery({
    ...publishedLessonQueryOptions(route?.lessonId ?? ''),
    enabled: route !== null,
  });
  const topic = useQuery({
    ...topicQueryOptions(route?.topicId ?? ''),
    enabled: route !== null && Boolean(lesson.data),
  });

  if (!route) return <NotFound />;
  // An unpublished lesson answers 404 on refetch; never keep showing it.
  if (lesson.isError && lessonFailureKind(lesson.error) === 'not-found') {
    return <NotFound />;
  }
  const data = lesson.data;
  // The URL's topic must be the lesson's topic.
  if (data && data.topicId !== route.topicId) return <NotFound />;
  const failure =
    !data && lesson.isError ? lessonFailureKind(lesson.error) : null;
  if (failure === 'not-found') return <NotFound />;

  const back = (
    <Link
      className="text-link"
      to={topicPath(route.subjectCode, route.topicId)}
    >
      Về chuyên đề
    </Link>
  );
  if (data) {
    const topicName = topic.data?.topic.name;
    return (
      <div className="page">
        <nav aria-label="Đường dẫn bài giảng">
          <ol className="breadcrumb">
            <li>
              <Link to={knowledgeMapPath(route.subjectCode)}>
                Bản đồ kiến thức
              </Link>
            </li>
            <li>
              <Link to={topicPath(route.subjectCode, route.topicId)}>
                {topicName ?? 'Về chuyên đề'}
              </Link>
            </li>
            <li aria-current="page">{data.title}</li>
          </ol>
        </nav>
        <LessonArticle lesson={data}>
          {userId && (
            <LessonCompletion
              key={`${userId}:${data.id}`}
              userId={userId}
              lessonId={data.id}
              topicId={data.topicId}
            />
          )}
        </LessonArticle>
        <LessonRelatedNavigation
          subjectCode={route.subjectCode}
          topicId={route.topicId}
          currentLessonId={data.id}
          topicName={topicName}
        />
      </div>
    );
  }
  return (
    <div className="page" aria-busy={!failure}>
      <PageHeader title="Bài giảng" />
      <section className="card">
        {!failure && <p role="status">Đang tải bài giảng…</p>}
        {failure === 'unauthorized' && (
          <>
            <p role="status">Bạn cần đăng nhập để xem bài giảng này.</p>
            <Link className="button primary" to="/login">
              Đăng nhập
            </Link>
          </>
        )}
        {failure && failure !== 'unauthorized' && (
          <>
            <p role="alert">Không tải được bài giảng lúc này.</p>
            <div className="row wrap">
              <button
                type="button"
                className="button primary"
                disabled={lesson.isFetching}
                onClick={() => void lesson.refetch()}
              >
                Thử lại
              </button>
              {back}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
