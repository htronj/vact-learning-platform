import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { useAccount } from '../auth/account-context';
import {
  knowledgeMapPath,
  lessonPath,
  type SubjectCode,
} from '../curriculum/topic-route';
import {
  topicLessonsQueryOptions,
  topicProgressQueryOptions,
} from './learner-lesson-api';
import { lessonFailureKind } from './lesson-api';

/** Published lessons of a topic, shown on the learner's topic page. */
export function TopicLessons({
  subjectCode,
  topicId,
}: {
  subjectCode: SubjectCode;
  topicId: string;
}) {
  const userId = useAccount()?.userId;
  const lessons = useQuery(topicLessonsQueryOptions(topicId));
  const progress = useQuery(topicProgressQueryOptions(topicId, userId));
  const completedIds = new Set(
    progress.data?.lessons
      .filter((lesson) => lesson.status === 'completed')
      .map((lesson) => lesson.lessonId),
  );
  return (
    <section className="card" aria-labelledby="topic-lessons-heading">
      <h2 id="topic-lessons-heading">Bài giảng</h2>
      {progress.data && (
        <div className="topic-progress">
          <p id="topic-progress-label">
            {`Tiến độ: ${progress.data.percent}% (${progress.data.completedCount}/${progress.data.lessonCount} bài)`}
          </p>
          <progress
            aria-labelledby="topic-progress-label"
            max={100}
            value={progress.data.percent}
          />
        </div>
      )}
      {progress.isError && (
        <div>
          <p className="muted" role="status">
            Không tải được tiến độ chuyên đề.
          </p>
          <button
            type="button"
            className="button small"
            disabled={progress.isFetching}
            onClick={() => void progress.refetch()}
          >
            Thử lại
          </button>
        </div>
      )}
      {lessons.isPending ? (
        <p role="status">Đang tải bài giảng…</p>
      ) : lessons.isError && !lessons.data ? (
        <div role="alert">
          <p>
            {lessonFailureKind(lessons.error) === 'unauthorized'
              ? 'Đăng nhập để xem bài giảng.'
              : 'Không tải được bài giảng.'}
          </p>
          {lessonFailureKind(lessons.error) === 'unavailable' && (
            <button
              type="button"
              className="button small"
              disabled={lessons.isFetching}
              onClick={() => void lessons.refetch()}
            >
              Thử lại
            </button>
          )}
        </div>
      ) : lessons.data.items.length === 0 ? (
        <div className="stack">
          <p className="muted">Chuyên đề này chưa có bài giảng được công bố.</p>
          <div>
            <Link
              className="text-link small"
              to={knowledgeMapPath(subjectCode)}
            >
              Xem chuyên đề khác trên bản đồ kiến thức
            </Link>
          </div>
        </div>
      ) : (
        <ol className="lesson-list">
          {lessons.data.items.map((lesson) => (
            <li key={lesson.id} className="lesson-row">
              <div>
                <Link
                  className="text-link"
                  to={lessonPath(subjectCode, topicId, lesson.id)}
                >
                  {lesson.title}
                </Link>
                {lesson.lessonType && (
                  <small className="muted">{lesson.lessonType}</small>
                )}
              </div>
              {completedIds.has(lesson.id) && (
                <span className="badge success">Đã hoàn thành</span>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
