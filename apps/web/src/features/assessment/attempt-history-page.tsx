import { useQuery } from '@tanstack/react-query';
import type {
  AttemptHistoryItem,
  AttemptStatus,
  ListAttemptsResponse,
} from '@vact/contracts';
import { useState } from 'react';
import { Link } from 'react-router';
import { Icon } from '../../components/icon';
import { useAccount } from '../auth/account-context';
import { EmptyPage, PageHeader } from '../workspace/workspace';
import { attemptFailureKind, attemptHistoryQueryOptions } from './attempt-api';

const PAGE_SIZE = 10;

const statusLabels: Record<AttemptStatus, string> = {
  IN_PROGRESS: 'Đang làm',
  SUBMITTED: 'Đã nộp',
  EXPIRED: 'Hết giờ',
  GRADED: 'Đã chấm',
};

const statusTones: Record<AttemptStatus, string> = {
  IN_PROGRESS: 'warning',
  SUBMITTED: 'primary',
  EXPIRED: 'danger',
  GRADED: 'success',
};

const modeLabels: Record<AttemptHistoryItem['mode'], string> = {
  EXAM: 'Thi thử',
  TOPIC_PRACTICE: 'Luyện chuyên đề',
  CUSTOM_PRACTICE: 'Luyện tự chọn',
  WEAK_TOPIC: 'Ôn điểm yếu',
  MISTAKE_REVIEW: 'Ôn lỗi sai',
  DIAGNOSTIC: 'Chẩn đoán',
};

const filterOptions: readonly {
  readonly value: AttemptStatus | 'ALL';
  readonly label: string;
}[] = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'GRADED', label: 'Đã chấm' },
  { value: 'EXPIRED', label: 'Hết giờ' },
  { value: 'IN_PROGRESS', label: 'Đang làm' },
];

function formatScore(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return Number.isInteger(value)
    ? String(value)
    : value.toFixed(2).replace(/\.?0+$/, '');
}

function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date);
}

/** Pure presentational view for owner-scoped attempt history (T039.3). */
export function AttemptHistoryView({
  data,
  statusFilter,
  offset,
  pageSize = PAGE_SIZE,
  onStatusFilterChange,
  onPageChange,
}: {
  data: ListAttemptsResponse;
  statusFilter: AttemptStatus | 'ALL';
  offset: number;
  pageSize?: number;
  onStatusFilterChange?: (status: AttemptStatus | 'ALL') => void;
  onPageChange?: (nextOffset: number) => void;
}) {
  const hasPrev = offset > 0;
  const hasNext = offset + data.items.length < data.total;

  return (
    <div className="page">
      <PageHeader
        title="Lịch sử làm bài"
        description="Danh sách các lượt thi và luyện tập thuộc tài khoản của bạn."
      />

      <section className="card stack">
        <div
          className="row wrap"
          role="group"
          aria-label="Lọc theo trạng thái lượt làm bài"
        >
          {filterOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              className={
                statusFilter === option.value
                  ? 'button small primary'
                  : 'button small'
              }
              aria-pressed={statusFilter === option.value}
              onClick={() => onStatusFilterChange?.(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>

        {data.items.length === 0 ? (
          <div className="stack">
            <p className="muted">
              Chưa có lượt làm bài nào phù hợp với bộ lọc hiện tại.
            </p>
            <div>
              <Link className="button primary" to="/exam">
                Về sảnh luyện đề
              </Link>
            </div>
          </div>
        ) : (
          <ul className="stack" aria-label="Danh sách lượt làm bài">
            {data.items.map((item) => {
              const isFinalized =
                item.status === 'GRADED' || item.status === 'EXPIRED';
              const hasReleasedScore =
                item.rawScore !== null &&
                item.correctCount !== null &&
                item.wrongCount !== null &&
                item.blankCount !== null;
              const rawScore = item.rawScore;

              return (
                <li
                  key={item.attemptId}
                  className="card between wrap"
                  data-attempt-id={item.attemptId}
                >
                  <div className="stack">
                    <div className="row wrap">
                      <strong>{item.examTitle ?? 'Lượt luyện tập'}</strong>
                      <span className={`badge ${statusTones[item.status]}`}>
                        {statusLabels[item.status]}
                      </span>
                      <span className="badge">{modeLabels[item.mode]}</span>
                    </div>
                    <p className="muted small exam-numeric">
                      Bắt đầu: {formatDateTime(item.startedAt)}
                      {item.finalizedAt
                        ? ` · Chốt lúc: ${formatDateTime(item.finalizedAt)}`
                        : ''}{' '}
                      · {item.questionCount} câu
                    </p>
                    {isFinalized ? (
                      hasReleasedScore && rawScore !== null ? (
                        <p className="small exam-numeric">
                          <strong>Điểm mô phỏng:</strong>{' '}
                          {formatScore(rawScore)} / {formatScore(item.maxScore)}{' '}
                          · Đúng {item.correctCount} · Sai {item.wrongCount} ·
                          Bỏ trống {item.blankCount}
                        </p>
                      ) : (
                        <p className="muted small">
                          Điểm mô phỏng sẽ hiển thị khi đến thời điểm công bố.
                        </p>
                      )
                    ) : (
                      <p className="muted small">
                        Lượt làm chưa chốt — điểm và đáp án đang được ẩn.
                      </p>
                    )}
                  </div>

                  <div className="row wrap">
                    {isFinalized ? (
                      <Link
                        className="button small primary"
                        to={`/exam/${item.attemptId}/review`}
                      >
                        Xem lại bài
                        <Icon name="arrowRight" size={16} />
                      </Link>
                    ) : (
                      <Link
                        className="button small primary"
                        to={`/exam/${item.attemptId}`}
                      >
                        Làm tiếp
                        <Icon name="arrowRight" size={16} />
                      </Link>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {data.total > 0 && (
          <div className="between wrap">
            <span className="muted small exam-numeric">
              Hiển thị {offset + 1}–{offset + data.items.length} / {data.total}{' '}
              lượt
            </span>
            <div className="row wrap">
              <button
                type="button"
                className="button small"
                disabled={!hasPrev}
                onClick={() => onPageChange?.(Math.max(0, offset - pageSize))}
              >
                <Icon name="arrowLeft" size={16} />
                Trang trước
              </button>
              <button
                type="button"
                className="button small"
                disabled={!hasNext}
                onClick={() => onPageChange?.(offset + pageSize)}
              >
                Trang sau
                <Icon name="arrowRight" size={16} />
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

/** Route target for `/exam/history` (T039.3). */
export function AttemptHistoryPage() {
  const account = useAccount();
  const [statusFilter, setStatusFilter] = useState<AttemptStatus | 'ALL'>(
    'ALL',
  );
  const [offset, setOffset] = useState(0);

  const query = useQuery({
    ...attemptHistoryQueryOptions(account?.userId, {
      limit: PAGE_SIZE,
      offset,
      ...(statusFilter !== 'ALL' ? { status: statusFilter } : {}),
    }),
    enabled: account !== undefined,
  });

  const errorKind = query.isError ? attemptFailureKind(query.error) : null;

  if (errorKind === 'unauthorized') {
    return (
      <EmptyPage title="Cần đăng nhập để xem lịch sử">
        <p>Vui lòng đăng nhập để xem các lượt làm bài của bạn.</p>
        <Link className="button primary" to="/login">
          Đăng nhập
        </Link>
      </EmptyPage>
    );
  }

  if (errorKind === 'forbidden') {
    return (
      <EmptyPage title="Không có quyền truy cập">
        <p>Tài khoản hiện tại chưa được cấp quyền xem lịch sử làm bài.</p>
        <Link className="button" to="/exam">
          Về sảnh luyện đề
        </Link>
      </EmptyPage>
    );
  }

  if (query.data) {
    return (
      <AttemptHistoryView
        data={query.data}
        statusFilter={statusFilter}
        offset={offset}
        pageSize={PAGE_SIZE}
        onStatusFilterChange={(next) => {
          setStatusFilter(next);
          setOffset(0);
        }}
        onPageChange={setOffset}
      />
    );
  }

  if (query.isError) {
    return (
      <EmptyPage title="Không thể tải lịch sử làm bài">
        <p>Đã có lỗi khi tải dữ liệu từ máy chủ. Vui lòng thử lại.</p>
        <div className="row wrap">
          <button
            type="button"
            className="button primary"
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            {query.isFetching ? 'Đang tải…' : 'Thử lại'}
          </button>
          <Link className="button" to="/exam">
            Về sảnh luyện đề
          </Link>
        </div>
      </EmptyPage>
    );
  }

  return (
    <EmptyPage title="Đang tải lịch sử làm bài">
      <p role="status" aria-live="polite">
        Đang tải danh sách lượt làm bài…
      </p>
    </EmptyPage>
  );
}
