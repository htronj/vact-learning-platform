import { Icon } from '../../components/icon';
import { Progress } from '../workspace/workspace';
import type { ExamProgressSummary } from './exam-state';

/**
 * Exam progress bar and previous/next question navigation bar (T033.5),
 * supporting mouse, touch (>= 44px targets), and keyboard navigation.
 */
export function ExamProgressStrip({
  progress,
  currentOrder,
}: {
  progress: ExamProgressSummary;
  currentOrder: number;
}) {
  return (
    <section
      className="card exam-progress-strip"
      aria-label="Tiến độ làm bài"
    >
      <div className="between wrap small">
        <strong className="exam-numeric">
          Đã làm {progress.answeredCount}/{progress.totalCount} câu (
          {progress.percent}%)
        </strong>
        <span className="muted exam-numeric">
          Đang ở câu {currentOrder}/{progress.totalCount} · Còn{' '}
          {progress.unansweredCount} câu chưa làm
        </span>
      </div>
      <Progress
        value={progress.percent}
        tone={progress.percent === 100 ? 'success' : 'primary'}
        label={`Tiến độ làm bài: đã làm ${progress.answeredCount} trên ${progress.totalCount} câu`}
      />
    </section>
  );
}

export function ExamNavigationBar({
  previousOrder,
  nextOrder,
  nextUnansweredOrder,
  onSelectOrder,
}: {
  previousOrder: number | null;
  nextOrder: number | null;
  nextUnansweredOrder: number | null;
  onSelectOrder: (order: number) => void;
}) {
  return (
    <nav
      className="exam-actions exam-nav-bar"
      aria-label="Điều hướng câu hỏi"
    >
      <button
        type="button"
        className="button"
        disabled={previousOrder === null}
        onClick={() => {
          if (previousOrder !== null) onSelectOrder(previousOrder);
        }}
      >
        <Icon name="arrowLeft" size={16} />
        Câu trước
      </button>

      <div className="row wrap exam-nav-middle">
        {nextUnansweredOrder !== null && (
          <button
            type="button"
            className="button small soft"
            onClick={() => onSelectOrder(nextUnansweredOrder)}
          >
            Câu chưa làm (#{nextUnansweredOrder})
          </button>
        )}
        <span className="muted small exam-shortcut-hint">
          Phím tắt: [ / ]
        </span>
      </div>

      <button
        type="button"
        className="button primary"
        disabled={nextOrder === null}
        onClick={() => {
          if (nextOrder !== null) onSelectOrder(nextOrder);
        }}
      >
        Câu tiếp
        <Icon name="arrowRight" size={16} />
      </button>
    </nav>
  );
}
