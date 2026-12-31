import { useQuery } from '@tanstack/react-query';
import type {
  AttemptReviewQuestion,
  AttemptReviewResponse,
} from '@vact/contracts';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { Icon } from '../../components/icon';
import { MathText } from '../../components/math-text';
import { useAccount } from '../auth/account-context';
import { isSubjectCode } from '../curriculum/topic-route';
import { EmptyPage, PageHeader } from '../workspace/workspace';
import {
  attemptReviewFailureKind,
  attemptReviewQueryOptions,
} from './attempt-api';
import { ExamStimulusPanel } from './exam-stimulus-panel';

const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ReviewFilter = 'all' | 'correct' | 'wrong' | 'blank' | 'marked';

const reviewFilterOptions: readonly {
  readonly value: ReviewFilter;
  readonly label: string;
}[] = [
  { value: 'all', label: 'Tất cả' },
  { value: 'correct', label: 'Làm đúng' },
  { value: 'wrong', label: 'Làm sai' },
  { value: 'blank', label: 'Bỏ trống' },
  { value: 'marked', label: 'Đã đánh dấu' },
];

function formatScore(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return Number.isInteger(value)
    ? String(value)
    : value.toFixed(2).replace(/\.?0+$/, '');
}

function formatDateTime(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date);
}

function matchesFilter(
  question: AttemptReviewQuestion,
  filter: ReviewFilter,
  feedbackReleased: boolean,
): boolean {
  if (filter === 'all') return true;
  if (filter === 'marked') return question.isMarked;
  if (filter === 'blank') return question.selectedOptionId === null;
  if (!feedbackReleased) return true;
  if (filter === 'correct') return question.isCorrect === true;
  return question.selectedOptionId !== null && question.isCorrect === false;
}

/** Pure presentational Review Mode view respecting release policy (T039.3). */
export function AttemptReviewView({
  review,
  initialFilter = 'all',
}: {
  review: AttemptReviewResponse;
  initialFilter?: ReviewFilter;
}) {
  const [filter, setFilter] = useState<ReviewFilter>(initialFilter);
  const isExpired = review.status === 'EXPIRED';
  const scoreReleaseText = formatDateTime(review.scoreReleaseAt);
  const effectiveFeedbackReleaseAt =
    review.feedbackReleaseAt ?? review.scoreReleaseAt;
  const feedbackReleaseText = formatDateTime(effectiveFeedbackReleaseAt);

  const visibleQuestions = review.questions.filter((q) =>
    matchesFilter(q, filter, review.feedbackReleased),
  );

  const availableFilters = review.feedbackReleased
    ? reviewFilterOptions
    : reviewFilterOptions.filter(
        (opt) => opt.value !== 'correct' && opt.value !== 'wrong',
      );

  return (
    <div className="page">
      <div className="row wrap">
        <Link className="button small" to="/exam/history">
          <Icon name="arrowLeft" size={16} />
          Lịch sử làm bài
        </Link>
      </div>

      <PageHeader
        title={`Xem lại: ${review.examTitle ?? 'Lượt làm bài'}`}
        description={
          isExpired
            ? 'Lượt làm bài hết giờ và được chốt tự động bằng các đáp án hợp lệ đã lưu trước đó.'
            : 'Xem lại chi tiết bài làm theo chính sách công bố kết quả.'
        }
      />

      <section className="card stack">
        <div className="row wrap">
          <span className={`badge ${isExpired ? 'danger' : 'success'}`}>
            {isExpired ? 'EXPIRED · Hết giờ' : 'Đã chấm'}
          </span>
          <span className="muted small exam-numeric">
            Chốt lúc: {formatDateTime(review.finalizedAt) ?? '—'} ·{' '}
            {review.questionCount} câu
          </span>
        </div>

        {review.scoreReleased &&
        review.rawScore !== undefined &&
        review.correctCount !== undefined &&
        review.wrongCount !== undefined &&
        review.blankCount !== undefined ? (
          <dl className="exam-submit-stats exam-numeric">
            <div className="stat">
              <dt className="muted small">Điểm mô phỏng</dt>
              <dd>
                <strong>
                  {formatScore(review.rawScore)} /{' '}
                  {formatScore(review.maxScore)}
                </strong>
              </dd>
            </div>
            <div className="stat">
              <dt className="muted small">Đúng</dt>
              <dd>
                <strong>{review.correctCount}</strong>
              </dd>
            </div>
            <div className="stat">
              <dt className="muted small">Sai</dt>
              <dd>
                <strong>{review.wrongCount}</strong>
              </dd>
            </div>
            <div className="stat">
              <dt className="muted small">Bỏ trống</dt>
              <dd>
                <strong>{review.blankCount}</strong>
              </dd>
            </div>
          </dl>
        ) : (
          <div className="feedback warning" role="status">
            <div className="row wrap">
              <Icon name="alert" size={18} />
              <span>
                Điểm mô phỏng chưa đến thời điểm công bố
                {scoreReleaseText
                  ? ` (dự kiến mở lúc ${scoreReleaseText})`
                  : ''}
                .
              </span>
            </div>
          </div>
        )}

        {!review.feedbackReleased && (
          <div className="feedback info" role="status">
            <div className="row wrap">
              <Icon name="alert" size={18} />
              <span>
                Đáp án đúng, trạng thái đúng/sai và lời giải chi tiết hiện đang
                được ẩn
                {feedbackReleaseText
                  ? ` (dự kiến mở lúc ${feedbackReleaseText})`
                  : ''}
                .
              </span>
            </div>
          </div>
        )}
      </section>

      <section className="stack" aria-label="Danh sách câu hỏi xem lại">
        <div className="row wrap" role="group" aria-label="Lọc câu hỏi xem lại">
          {availableFilters.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={
                filter === opt.value ? 'button small primary' : 'button small'
              }
              aria-pressed={filter === opt.value}
              onClick={() => setFilter(opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {visibleQuestions.length === 0 ? (
          <section className="card">
            <p className="muted">Không có câu hỏi nào thuộc bộ lọc này.</p>
          </section>
        ) : (
          visibleQuestions.map((question) => {
            const isBlank = question.selectedOptionId === null;
            const isCorrect =
              review.feedbackReleased && question.isCorrect === true;
            const isWrong =
              review.feedbackReleased &&
              !isBlank &&
              question.isCorrect === false;

            return (
              <article
                key={question.attemptQuestionId}
                className="card stack"
                data-question-order={question.sortOrder}
              >
                <div className="between wrap">
                  <div className="row wrap">
                    <h2>Câu {question.sortOrder}</h2>
                    <span className="badge primary">
                      {question.subjectName}
                    </span>
                    {question.isMarked && (
                      <span className="badge warning">Đã đánh dấu</span>
                    )}
                    {review.feedbackReleased && (
                      <span
                        className={`badge ${
                          isCorrect ? 'success' : isWrong ? 'danger' : 'warning'
                        }`}
                      >
                        {isCorrect
                          ? `Đúng · +${formatScore(question.awardedPoints ?? 0)} điểm`
                          : isWrong
                            ? 'Sai · 0 điểm'
                            : 'Bỏ trống · 0 điểm'}
                      </span>
                    )}
                  </div>
                  <span className="muted small exam-numeric">
                    {formatScore(question.points)} điểm
                  </span>
                </div>

                {question.groupVersionId && question.groupContent && (
                  <ExamStimulusPanel
                    group={{
                      id: question.groupVersionId,
                      title: question.groupTitle ?? 'Dữ kiện chung',
                      sectionCode: isSubjectCode(
                        question.subjectCode.toLowerCase(),
                      )
                        ? (question.subjectCode.toLowerCase() as
                            'vi' | 'en' | 'math' | 'sci')
                        : 'vi',
                      questionOrders: [question.sortOrder],
                      passage: question.groupContent,
                    }}
                    stacked
                  />
                )}

                <div className="question-text">
                  <MathText text={question.content} />
                </div>

                <ul className="stack">
                  {question.options.map((option, index) => {
                    const isSelected = option.id === question.selectedOptionId;
                    const isKey =
                      review.feedbackReleased &&
                      option.id === question.correctOptionId;
                    const label = letters[index] ?? String(index + 1);

                    return (
                      <li
                        key={option.id}
                        className="row wrap"
                        data-selected={isSelected ? 'true' : 'false'}
                        data-correct={
                          review.feedbackReleased
                            ? isKey
                              ? 'true'
                              : 'false'
                            : undefined
                        }
                      >
                        <strong>{label}.</strong>
                        <MathText text={option.content} />
                        {isSelected && (
                          <span className="badge">Bạn đã chọn</span>
                        )}
                        {isKey && (
                          <span className="badge success">Đáp án đúng</span>
                        )}
                      </li>
                    );
                  })}
                </ul>

                {isBlank && (
                  <p className="muted small">Bạn đã bỏ trống câu hỏi này.</p>
                )}

                {review.feedbackReleased && question.explanation && (
                  <div className="feedback info">
                    <div className="stack">
                      <strong>Lời giải</strong>
                      <MathText text={question.explanation} />
                    </div>
                  </div>
                )}

                {review.feedbackReleased && question.hint && (
                  <p className="muted small">
                    <strong>Gợi ý:</strong> <MathText text={question.hint} />
                  </p>
                )}
              </article>
            );
          })
        )}
      </section>
    </div>
  );
}

/** Route target for `/exam/:id/review` (T039.3). */
export function AttemptReviewPage() {
  const { id } = useParams();
  const account = useAccount();
  const validId = id && uuidPattern.test(id) ? id.toLowerCase() : null;

  const query = useQuery({
    ...attemptReviewQueryOptions(validId ?? '', account?.userId),
    enabled: validId !== null && account !== undefined,
  });

  if (!validId) {
    return (
      <EmptyPage title="Không tìm thấy lượt làm bài">
        <p>Mã lượt làm bài không hợp lệ.</p>
        <Link className="button primary" to="/exam/history">
          Về lịch sử làm bài
        </Link>
      </EmptyPage>
    );
  }

  const errorKind = query.isError
    ? attemptReviewFailureKind(query.error)
    : null;

  if (errorKind === 'unauthorized') {
    return (
      <EmptyPage title="Cần đăng nhập để xem lại bài">
        <p>Vui lòng đăng nhập để xem kết quả lượt làm bài của bạn.</p>
        <Link className="button primary" to="/login">
          Đăng nhập
        </Link>
      </EmptyPage>
    );
  }

  if (errorKind === 'forbidden') {
    return (
      <EmptyPage title="Không có quyền truy cập lượt làm bài">
        <p>Lượt làm bài này không thuộc tài khoản hiện tại.</p>
        <Link className="button" to="/exam/history">
          Về lịch sử làm bài
        </Link>
      </EmptyPage>
    );
  }

  if (errorKind === 'not-finalized') {
    return (
      <EmptyPage title="Lượt làm bài chưa chốt">
        <p>Bạn chỉ có thể xem lại sau khi nộp bài hoặc khi lượt làm hết giờ.</p>
        <div className="row wrap">
          <Link className="button primary" to={`/exam/${validId}`}>
            Quay lại làm tiếp
          </Link>
          <Link className="button" to="/exam/history">
            Về lịch sử làm bài
          </Link>
        </div>
      </EmptyPage>
    );
  }

  if (errorKind === 'not-found') {
    return (
      <EmptyPage title="Không tìm thấy lượt làm bài">
        <p>Phiên làm bài không tồn tại hoặc không thuộc tài khoản của bạn.</p>
        <Link className="button primary" to="/exam/history">
          Về lịch sử làm bài
        </Link>
      </EmptyPage>
    );
  }

  if (query.data) {
    return <AttemptReviewView review={query.data} />;
  }

  if (query.isError) {
    return (
      <EmptyPage title="Không thể tải màn xem lại bài">
        <p>Đã có lỗi khi tải dữ liệu xem lại từ máy chủ. Vui lòng thử lại.</p>
        <div className="row wrap">
          <button
            type="button"
            className="button primary"
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            {query.isFetching ? 'Đang tải…' : 'Thử lại'}
          </button>
          <Link className="button" to="/exam/history">
            Về lịch sử làm bài
          </Link>
        </div>
      </EmptyPage>
    );
  }

  return (
    <EmptyPage title="Đang tải màn xem lại bài">
      <p role="status" aria-live="polite">
        Đang tải dữ liệu xem lại theo chính sách công bố…
      </p>
    </EmptyPage>
  );
}
