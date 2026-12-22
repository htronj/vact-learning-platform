import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Icon } from '../../components/icon';
import {
  knowledgeMapPath,
  lessonPath,
  topicPath,
  type SubjectCode,
} from '../curriculum/topic-route';
import { topicLessonsQueryOptions } from './learner-lesson-api';

/**
 * Bidirectional navigation block rendered beneath a lesson (T078.6): lets the
 * learner jump to previous/next lessons in the same topic, return to the topic,
 * or open the subject knowledge map.
 */
export function LessonRelatedNavigation({
  subjectCode,
  topicId,
  currentLessonId,
  topicName,
}: {
  subjectCode: SubjectCode;
  topicId: string;
  currentLessonId: string;
  topicName?: string;
}) {
  const lessons = useQuery(topicLessonsQueryOptions(topicId));
  const items = lessons.data?.items ?? [];
  const currentIndex = items.findIndex((item) => item.id === currentLessonId);
  const previousLesson = currentIndex > 0 ? items[currentIndex - 1] : null;
  const nextLesson =
    currentIndex >= 0 && currentIndex < items.length - 1
      ? items[currentIndex + 1]
      : null;
  const otherLessons = items.filter((item) => item.id !== currentLessonId);

  return (
    <section
      className="card lesson-related-card"
      aria-labelledby="lesson-related-heading"
    >
      <div className="between wrap">
        <h2 id="lesson-related-heading">
          {topicName
            ? `Bài giảng cùng chuyên đề · ${topicName}`
            : 'Bài giảng cùng chuyên đề'}
        </h2>
        <div className="row wrap">
          <Link className="button small" to={topicPath(subjectCode, topicId)}>
            <Icon name="arrowLeft" size={16} />
            Về chuyên đề
          </Link>
          <Link className="button small" to={knowledgeMapPath(subjectCode)}>
            <Icon name="map" size={16} />
            Bản đồ kiến thức
          </Link>
        </div>
      </div>

      {(previousLesson || nextLesson) && (
        <div className="lesson-pager-nav">
          {previousLesson ? (
            <Link
              className="button small"
              to={lessonPath(subjectCode, topicId, previousLesson.id)}
            >
              <Icon name="arrowLeft" size={16} />
              Bài trước: {previousLesson.title}
            </Link>
          ) : (
            <span />
          )}
          {nextLesson && (
            <Link
              className="button primary small"
              to={lessonPath(subjectCode, topicId, nextLesson.id)}
            >
              Bài tiếp theo: {nextLesson.title}
              <Icon name="arrowRight" size={16} />
            </Link>
          )}
        </div>
      )}

      {lessons.isPending ? (
        <p className="muted small" role="status">
          Đang tải danh sách bài cùng chuyên đề…
        </p>
      ) : lessons.isError && !lessons.data ? (
        <div className="row wrap" role="status">
          <p className="muted small">
            Chưa tải được danh sách bài cùng chuyên đề.
          </p>
          <button
            type="button"
            className="button small"
            disabled={lessons.isFetching}
            onClick={() => void lessons.refetch()}
          >
            Thử lại
          </button>
        </div>
      ) : otherLessons.length === 0 ? (
        <p className="muted small">
          Chuyên đề này hiện chưa có bài giảng khác.
        </p>
      ) : (
        <ul className="lesson-related-list">
          {otherLessons.map((item) => (
            <li key={item.id}>
              <Link
                className="text-link"
                to={lessonPath(subjectCode, topicId, item.id)}
              >
                {item.title}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
