import type { SubmitAttemptResponse } from '@vact/contracts';
import { Link } from 'react-router';
import { Icon } from '../../components/icon';
import { Modal, PageHeader } from '../workspace/workspace';
import type { ExamProgressSummary } from './exam-state';
import type { ExamAttemptSnapshot } from './exam-types';

function formatScoreValue(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return Number.isInteger(value)
    ? String(value)
    : value.toFixed(2).replace(/\.?0+$/, '');
}

/**
 * Two-step submission confirmation dialog (T033.6): prevents accidental
 * one-click submission, warns about unanswered and flagged questions, and lets
 * the learner return to continue or jump directly to the first unanswered item.
 */
export function ExamSubmitDialog({
  attemptTitle,
  progress,
  markedCount,
  unansweredOrders,
  submitting = false,
  submitError = null,
  onCancel,
  onJumpToQuestion,
  onConfirm,
}: {
  attemptTitle: string;
  progress: ExamProgressSummary;
  markedCount: number;
  unansweredOrders: readonly number[];
  submitting?: boolean;
  submitError?: string | null;
  onCancel: () => void;
  onJumpToQuestion?: (order: number) => void;
  onConfirm: () => void;
}) {
  const firstUnanswered = unansweredOrders[0];
  const previewOrders = unansweredOrders.slice(0, 8);
  const hiddenCount = Math.max(
    0,
    unansweredOrders.length - previewOrders.length,
  );

  return (
    <Modal
      title="Xác nhận nộp bài"
      onClose={() => {
        if (!submitting) onCancel();
      }}
    >
      <div className="stack exam-submit-body">
        <p className="muted small">{attemptTitle}</p>

        <dl className="exam-submit-stats exam-numeric">
          <div className="stat">
            <dt className="muted small">Đã trả lời</dt>
            <dd>
              <strong>
                {progress.answeredCount}/{progress.totalCount}
              </strong>
            </dd>
          </div>
          <div className="stat">
            <dt className="muted small">Chưa trả lời</dt>
            <dd>
              <strong>{progress.unansweredCount}</strong>
            </dd>
          </div>
          <div className="stat">
            <dt className="muted small">Đang đánh dấu</dt>
            <dd>
              <strong>{markedCount}</strong>
            </dd>
          </div>
        </dl>

        {progress.unansweredCount > 0 ? (
          <div className="feedback warning exam-submit-warning" role="alert">
            <div className="row">
              <Icon name="alert" size={18} />
              <strong>
                Bạn còn {progress.unansweredCount} câu chưa trả lời.
              </strong>
            </div>
            <p className="small">
              Các câu bỏ trống được tính 0 điểm và lưu tách biệt với câu trả lời
              sai. Bạn có thể quay lại làm tiếp trước khi chốt nộp bài.
            </p>
            <p className="small exam-numeric">
              Câu chưa làm: {previewOrders.map((n) => `#${n}`).join(', ')}
              {hiddenCount > 0 ? ` và ${hiddenCount} câu khác` : ''}.
            </p>
            {firstUnanswered !== undefined && onJumpToQuestion && (
              <div>
                <button
                  type="button"
                  className="button small"
                  disabled={submitting}
                  onClick={() => onJumpToQuestion(firstUnanswered)}
                >
                  Đi tới câu chưa làm (#{firstUnanswered})
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="feedback success" role="status">
            <div className="row">
              <Icon name="check" size={18} />
              <strong>
                Bạn đã hoàn thành toàn bộ {progress.totalCount} câu hỏi.
              </strong>
            </div>
          </div>
        )}

        {markedCount > 0 && (
          <p className="muted small">
            Lưu ý: còn {markedCount} câu đang đánh dấu cờ xem lại.
          </p>
        )}

        {submitError && (
          <div className="feedback danger" role="alert">
            <div className="row">
              <Icon name="alert" size={18} />
              <span>{submitError}</span>
            </div>
          </div>
        )}

        <div className="row wrap exam-submit-actions">
          <button
            type="button"
            className="button"
            disabled={submitting}
            onClick={onCancel}
          >
            Quay lại làm tiếp
          </button>
          <button
            type="button"
            className="button primary"
            disabled={submitting}
            onClick={onConfirm}
          >
            {submitting ? 'Đang nộp bài…' : 'Xác nhận nộp bài'}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/** Post-submit summary shown after explicit confirmation without leaking answers. */
export function ExamSubmittedSummary({
  attempt,
  progress,
  markedCount,
  submissionResult,
  onRestartSample,
}: {
  attempt: ExamAttemptSnapshot;
  progress: ExamProgressSummary;
  markedCount: number;
  submissionResult?: SubmitAttemptResponse;
  onRestartSample?: () => void;
}) {
  const isExpired = submissionResult?.status === 'EXPIRED';

  return (
    <div className="page">
      <PageHeader
        title={isExpired ? 'Hết giờ · Đã chốt nộp bài' : 'Đã chốt nộp bài'}
        description={attempt.title}
      />
      <section className="card stack exam-submitted-card">
        {isExpired ? (
          <div className="feedback warning" role="status">
            <div className="row wrap">
              <Icon name="alert" size={18} />
              <span className="badge danger">EXPIRED</span>
              <strong>
                Lượt làm bài đã hết giờ và được chốt tự động bằng các đáp án hợp
                lệ đã lưu trước đó.
              </strong>
            </div>
          </div>
        ) : (
          <div className="feedback success" role="status">
            <div className="row">
              <Icon name="check" size={18} />
              <strong>Bài làm của bạn đã được chốt và khóa chỉnh sửa.</strong>
            </div>
          </div>
        )}

        {submissionResult ? (
          submissionResult.rawScore !== null &&
          submissionResult.correctCount !== null &&
          submissionResult.wrongCount !== null &&
          submissionResult.blankCount !== null ? (
            <>
              <dl className="exam-submit-stats exam-numeric">
                <div className="stat">
                  <dt className="muted small">Điểm mô phỏng</dt>
                  <dd>
                    <strong>
                      {formatScoreValue(submissionResult.rawScore)} /{' '}
                      {formatScoreValue(submissionResult.maxScore)}
                    </strong>
                  </dd>
                </div>
                <div className="stat">
                  <dt className="muted small">Đúng</dt>
                  <dd>
                    <strong>{submissionResult.correctCount}</strong>
                  </dd>
                </div>
                <div className="stat">
                  <dt className="muted small">Sai</dt>
                  <dd>
                    <strong>{submissionResult.wrongCount}</strong>
                  </dd>
                </div>
                <div className="stat">
                  <dt className="muted small">Bỏ trống</dt>
                  <dd>
                    <strong>{submissionResult.blankCount}</strong>
                  </dd>
                </div>
              </dl>
              <p className="muted small">
                Điểm mô phỏng được tính từ các đáp án đã lưu trên máy chủ. Đáp
                án và giải thích chi tiết sẽ hiển thị theo chính sách công bố
                của bài thi.
              </p>
            </>
          ) : (
            <p className="muted small">
              Điểm mô phỏng sẽ hiển thị khi đến thời điểm công bố của bài thi.
              Đáp án và giải thích chi tiết cũng tuân theo chính sách công bố.
            </p>
          )
        ) : (
          <>
            <dl className="exam-submit-stats exam-numeric">
              <div className="stat">
                <dt className="muted small">Đã trả lời</dt>
                <dd>
                  <strong>
                    {progress.answeredCount}/{progress.totalCount}
                  </strong>
                </dd>
              </div>
              <div className="stat">
                <dt className="muted small">Bỏ trống</dt>
                <dd>
                  <strong>{progress.unansweredCount}</strong>
                </dd>
              </div>
              <div className="stat">
                <dt className="muted small">Đã đánh dấu</dt>
                <dd>
                  <strong>{markedCount}</strong>
                </dd>
              </div>
            </dl>
            <p className="muted small">
              {attempt.isSample
                ? 'Đây là phiên đề mẫu trong phòng thi. Đáp án và điểm mô phỏng sẽ được trả sau khi kết nối luồng chấm điểm máy chủ.'
                : 'Điểm mô phỏng và nhận xét chi tiết sẽ hiển thị theo chính sách công bố của bài thi.'}
            </p>
          </>
        )}

        <div className="row wrap">
          {submissionResult && (
            <Link
              className="button primary"
              to={`/exam/${submissionResult.attemptId}/review`}
            >
              Xem lại bài
            </Link>
          )}
          <Link
            className={submissionResult ? 'button' : 'button primary'}
            to="/exam"
          >
            Về sảnh luyện đề
          </Link>
          {attempt.isSample && onRestartSample && (
            <button type="button" className="button" onClick={onRestartSample}>
              Làm lại đề mẫu
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
