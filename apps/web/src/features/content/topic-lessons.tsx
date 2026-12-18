import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { lessonPath, type SubjectCode } from '../curriculum/topic-route';
import { topicLessonsQueryOptions } from './learner-lesson-api';
import { lessonFailureKind } from './lesson-api';

/** Published lessons of a topic, shown on the learner's topic page. */
export function TopicLessons({
  subjectCode,
  topicId,
}: {
  subjectCode: SubjectCode;
  topicId: string;
}) {
  const lessons = useQuery(topicLessonsQueryOptions(topicId));
  return (
    <section className="card" aria-labelledby="topic-lessons-heading">
      <h2 id="topic-lessons-heading">Bài giảng</h2>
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
        <p className="muted">Chuyên đề này chưa có bài giảng được công bố.</p>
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
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
