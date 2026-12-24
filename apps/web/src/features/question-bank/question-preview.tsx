import { useId, useState } from 'react';
import { Icon } from '../../components/icon';
import { MathText } from '../../components/math-text';
import { ExamStimulusPanel } from '../assessment/exam-stimulus-panel';
import { QuestionPreviewImage } from './question-preview-image';
import {
  difficultyLabels,
  statusLabels,
  type QuestionPreviewItem,
  type TeacherSolutionData,
} from './question-preview-types';

export type QuestionPreviewProps =
  | {
      question: QuestionPreviewItem;
      audience: 'teacher';
      teacherSolution?: TeacherSolutionData;
      initialViewMode?: 'teacher' | 'student';
      initialImageFailed?: boolean;
      onRetryImage?: () => void;
    }
  | {
      question: QuestionPreviewItem;
      audience: 'student';
      initialImageFailed?: boolean;
      onRetryImage?: () => void;
    };

/**
 * Exam-faithful question preview for teachers (T027.2): renders shared
 * stimulus, illustrations (with broken-image fallback), LaTeX math, and A-D
 * options identically to the exam room, plus teacher-only answer key, hint,
 * and step-by-step explanation when permitted.
 */
export function QuestionPreview(props: QuestionPreviewProps) {
  const { question, audience, initialImageFailed = false, onRetryImage } =
    props;
  const headingId = useId();
  const [stacked, setStacked] = useState(false);
  const [viewMode, setViewMode] = useState<'teacher' | 'student'>(
    audience === 'teacher' ? (props.initialViewMode ?? 'teacher') : 'student',
  );

  // Enforce student/teacher separation both at compile time and at runtime.
  const canRevealSolution = audience === 'teacher' && viewMode === 'teacher';
  const effectiveSolution =
    canRevealSolution && props.audience === 'teacher'
      ? props.teacherSolution
      : undefined;
  const correctOption = effectiveSolution
    ? question.options.find(
        (option) => option.id === effectiveSolution.correctOptionId,
      )
    : undefined;

  const questionCard = (
    <article
      className="card stack exam-question-card question-preview-card"
      aria-labelledby={headingId}
    >
      <div className="between wrap">
        <div className="row wrap">
          <span className={`badge subject-badge-${question.subjectCode}`}>
            {question.sectionLabel}
          </span>
          {question.topicName && (
            <span className="badge muted">{question.topicName}</span>
          )}
          {question.difficulty && (
            <span className="badge muted">
              {difficultyLabels[question.difficulty]}
            </span>
          )}
          <span className="badge muted exam-numeric">
            {question.points} điểm
          </span>
          {question.estimatedMinutes !== undefined && (
            <span className="badge muted exam-numeric">
              ~{question.estimatedMinutes} phút
            </span>
          )}
          {question.versionNumber !== undefined && (
            <span className="badge muted exam-numeric">
              v{question.versionNumber}
            </span>
          )}
          {question.status && (
            <span className="badge muted">{statusLabels[question.status]}</span>
          )}
        </div>
      </div>

      <h2 id={headingId} className="question-preview-title">
        {question.order !== undefined
          ? `Câu ${question.order}`
          : 'Xem trước câu hỏi'}
      </h2>

      <div className="question-text">
        <MathText text={question.prompt} />
      </div>

      {question.image && (
        <QuestionPreviewImage
          image={question.image}
          initialFailed={initialImageFailed}
          onRetry={onRetryImage}
        />
      )}

      <ul className="question-preview-options" aria-label="Danh sách phương án">
        {question.options.map((option) => {
          const isCorrect =
            Boolean(effectiveSolution) &&
            option.id === effectiveSolution?.correctOptionId;

          return (
            <li
              key={option.id}
              className={
                isCorrect
                  ? 'question-preview-option is-correct'
                  : 'question-preview-option'
              }
              data-option-label={option.label}
              data-correct-option={isCorrect ? 'true' : undefined}
            >
              <div className="question-preview-option-row">
                <span className="exam-option-key" aria-hidden="true">
                  {option.label}
                </span>
                <div className="question-preview-option-body">
                  <MathText text={option.content} />
                  {option.image && (
                    <QuestionPreviewImage
                      image={option.image}
                      initialFailed={initialImageFailed}
                      onRetry={onRetryImage}
                    />
                  )}
                </div>
                {isCorrect && (
                  <span className="badge question-correct-badge">
                    <Icon name="check" size={14} />
                    <span>Đáp án đúng</span>
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {audience === 'teacher' && viewMode === 'student' && (
        <p className="muted small question-preview-hidden-note" role="status">
          Đang xem theo góc nhìn phòng thi của học sinh — đáp án, gợi ý và lời
          giải đang được ẩn.
        </p>
      )}

      {effectiveSolution && (
        <section
          className="question-teacher-solution stack"
          aria-label="Đáp án, gợi ý và lời giải cho giáo viên"
          data-teacher-solution="true"
        >
          <div className="between wrap">
            <strong className="question-solution-heading">
              <Icon name="check" size={16} />
              <span>
                Đáp án đúng:{' '}
                {correctOption
                  ? `Phương án ${correctOption.label}`
                  : 'Chưa khớp phương án'}
              </span>
            </strong>
            <span className="badge muted">Chỉ hiển thị cho giáo viên</span>
          </div>

          {effectiveSolution.hint && (
            <div className="question-solution-block">
              <h3>Gợi ý làm bài</h3>
              <div className="question-solution-math">
                <MathText text={effectiveSolution.hint} />
              </div>
            </div>
          )}

          <div className="question-solution-block">
            <h3>Lời giải chi tiết</h3>
            <div className="question-solution-math">
              <MathText text={effectiveSolution.explanation} />
            </div>
          </div>

          {(question.source || (question.tags && question.tags.length > 0)) && (
            <div className="row wrap question-preview-meta-footer">
              {question.source && (
                <span className="muted small">Nguồn: {question.source}</span>
              )}
              {question.tags?.map((tag) => (
                <span key={tag} className="badge muted">
                  #{tag}
                </span>
              ))}
            </div>
          )}
        </section>
      )}
    </article>
  );

  return (
    <section
      className="stack question-preview-shell"
      aria-label="Khung xem trước câu hỏi"
      data-preview-audience={audience}
      data-preview-mode={canRevealSolution ? 'teacher' : 'student'}
    >
      {audience === 'teacher' && (
        <div className="between wrap question-preview-toolbar">
          <p className="muted small">
            Bản xem trước dùng cùng bộ hiển thị dữ kiện và công thức LaTeX với
            phòng thi V-ACT.
          </p>
          <div
            className="row question-preview-mode-switch"
            role="group"
            aria-label="Chế độ xem trước"
          >
            <button
              type="button"
              className="button small"
              aria-pressed={viewMode === 'teacher'}
              onClick={() => setViewMode('teacher')}
            >
              Góc nhìn giáo viên
            </button>
            <button
              type="button"
              className="button small"
              aria-pressed={viewMode === 'student'}
              onClick={() => setViewMode('student')}
            >
              Góc nhìn phòng thi
            </button>
          </div>
        </div>
      )}

      {question.stimulusGroup ? (
        <div
          className={stacked ? 'question-grid stacked' : 'question-grid'}
          data-layout={stacked ? 'stacked' : 'split'}
        >
          <ExamStimulusPanel
            group={question.stimulusGroup}
            stacked={stacked}
            onToggleStacked={() => setStacked((value) => !value)}
            renderFigure={(figure) => (
              <QuestionPreviewImage
                image={figure}
                initialFailed={initialImageFailed}
                onRetry={onRetryImage}
              />
            )}
          />
          {questionCard}
        </div>
      ) : (
        questionCard
      )}
    </section>
  );
}
