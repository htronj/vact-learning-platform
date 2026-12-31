import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type MutableRefObject,
} from 'react';
import type {
  ListMistakesQuery,
  MistakeDetailResponse,
  MistakeListItem,
  MistakeSort,
  MistakeStatusFilter,
  QuestionDifficulty,
} from '@vact/contracts';
import { Link, useOutletContext } from 'react-router';
import { Icon } from '../../components/icon';
import type { AppOutletContext } from '../../layouts/app-layout';
import { readAccessToken } from '../auth/access-token';
import { Modal, PageHeader, Symbol } from '../workspace/workspace';
import {
  mistakeDetailQueryKey,
  mistakeDetailQueryOptions,
  mistakesFailureKind,
  mistakesListQueryOptions,
  mistakeSubjectsQueryOptions,
  mistakeSubjectTopicsQueryOptions,
  saveMyMistakeReason,
  type MistakesFailure,
} from './mistakes-api';

const PAGE_SIZE = 10;
const MAX_REASON_LENGTH = 500;

const DIFFICULTY_LABELS: Record<QuestionDifficulty, string> = {
  easy: 'Cơ bản',
  medium: 'Trung bình',
  hard: 'Nâng cao',
};

const DIFFICULTY_TONES: Record<QuestionDifficulty, string> = {
  easy: 'success',
  medium: 'warning',
  hard: 'danger',
};

const REASON_PRESETS = [
  'Đọc nhầm đề',
  'Quên kiến thức / công thức',
  'Tính toán nhầm',
  'Bẫy nhiễu đáp án',
  'Thiếu thời gian',
] as const;

const vietnamDateTimeFormatter = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return vietnamDateTimeFormatter.format(date);
}

function difficultyLabel(difficulty: QuestionDifficulty | null): string {
  return difficulty ? DIFFICULTY_LABELS[difficulty] : 'Chưa phân mức';
}

function difficultyTone(difficulty: QuestionDifficulty | null): string {
  return difficulty ? DIFFICULTY_TONES[difficulty] : '';
}

function failureMessage(kind: MistakesFailure): string {
  switch (kind) {
    case 'unauthorized':
      return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
    case 'forbidden':
      return 'Tài khoản của bạn chưa được cấp quyền truy cập sổ tay lỗi sai.';
    case 'not_found':
      return 'Không tìm thấy câu sai này hoặc kết quả chưa được công bố.';
    case 'invalid':
      return 'Dữ liệu lọc hoặc nguyên nhân sai chưa hợp lệ. Vui lòng kiểm tra lại.';
    default:
      return 'Không thể tải sổ tay lỗi sai lúc này. Vui lòng thử lại.';
  }
}

function optionLetter(index: number): string {
  return String.fromCharCode(65 + index);
}

export function MistakeDetailBody({
  userId,
  detail,
  onReasonUpdated,
  activeUserIdRef,
}: {
  userId: string;
  detail: MistakeDetailResponse;
  onReasonUpdated: () => void;
  activeUserIdRef: MutableRefObject<string>;
}) {
  const queryClient = useQueryClient();
  const reasonInputId = useId();
  const [reasonDraft, setReasonDraft] = useState(detail.mistakeReason ?? '');
  const [reasonMessage, setReasonMessage] = useState<string | null>(null);
  const [reasonError, setReasonError] = useState<string | null>(null);

  const reasonMutation = useMutation({
    mutationFn: ({
      requestUserId,
      questionId,
      reason,
    }: {
      requestUserId: string;
      questionId: string;
      reason: string | null;
    }) =>
      saveMyMistakeReason(questionId, reason, () =>
        readAccessToken(requestUserId),
      ),
    onSuccess: (updated, variables) => {
      if (activeUserIdRef.current !== variables.requestUserId) return;
      queryClient.setQueryData<MistakeDetailResponse>(
        mistakeDetailQueryKey(variables.requestUserId, variables.questionId),
        (prev) =>
          prev ? { ...prev, mistakeReason: updated.mistakeReason } : prev,
      );
      setReasonDraft(updated.mistakeReason ?? '');
      setReasonError(null);
      setReasonMessage(
        updated.mistakeReason
          ? 'Đã lưu nguyên nhân sai do bạn tự chọn.'
          : 'Đã xóa nguyên nhân sai.',
      );
      onReasonUpdated();
    },
    onError: (err, variables) => {
      if (activeUserIdRef.current !== variables.requestUserId) return;
      setReasonMessage(null);
      setReasonError(failureMessage(mistakesFailureKind(err)));
    },
  });

  function handleSaveReason() {
    const trimmed = reasonDraft.trim();
    if (!trimmed) {
      setReasonMessage(null);
      setReasonError('Vui lòng nhập hoặc chọn một nguyên nhân trước khi lưu.');
      return;
    }
    if (trimmed.length > MAX_REASON_LENGTH) {
      setReasonMessage(null);
      setReasonError(`Nguyên nhân sai tối đa ${MAX_REASON_LENGTH} ký tự.`);
      return;
    }
    reasonMutation.mutate({
      requestUserId: userId,
      questionId: detail.questionId,
      reason: trimmed,
    });
  }

  function handleClearReason() {
    reasonMutation.mutate({
      requestUserId: userId,
      questionId: detail.questionId,
      reason: null,
    });
  }

  return (
    <div className="stack mistakes-detail">
      <div className="row wrap">
        <span className="badge primary">Phiên bản v{detail.versionNo}</span>
        <span className={`badge ${difficultyTone(detail.difficulty)}`}>
          {difficultyLabel(detail.difficulty)}
        </span>
        <span className="badge danger">Sai {detail.wrongCount} lần</span>
        {detail.resolvedAt ? (
          <span className="badge success">Đã khắc phục</span>
        ) : (
          <span className="badge warning">Cần ôn</span>
        )}
      </div>

      <p className="muted small">
        {detail.subjectName}
        {detail.topicName ? ` · ${detail.topicName}` : ''} · Lần sai gần nhất:{' '}
        {formatDateTime(detail.lastWrongAt)}
        {detail.resolvedAt
          ? ` · Đã khắc phục lúc: ${formatDateTime(detail.resolvedAt)}`
          : ''}
      </p>

      {detail.groupContent ? (
        <section
          className="card mistakes-passage"
          aria-label="Đoạn văn ngữ liệu"
        >
          {detail.groupTitle ? <h3>{detail.groupTitle}</h3> : null}
          <p>{detail.groupContent}</p>
        </section>
      ) : null}

      <section
        className="stack"
        aria-label="Nội dung câu hỏi đúng phiên bản đã sai"
      >
        <p className="mistakes-question-text">{detail.content}</p>
        {detail.selectedOptionId === null ? (
          <p className="muted small">Bạn đã bỏ trống câu này ở lượt đó.</p>
        ) : null}
        <ul className="mistakes-options" aria-label="Các phương án trả lời">
          {detail.options.map((opt, idx) => {
            const isSelected = detail.selectedOptionId === opt.id;
            const isCorrect =
              detail.feedbackReleased && detail.correctOptionId === opt.id;
            const classes = [
              'mistakes-option',
              isCorrect ? 'is-correct' : '',
              isSelected && !isCorrect ? 'is-wrong' : '',
            ]
              .filter(Boolean)
              .join(' ');
            return (
              <li key={opt.id} className={classes}>
                <span className="mistakes-option-key">
                  {optionLetter(idx)}.
                </span>
                <span>{opt.content}</span>
                {isCorrect ? (
                  <span className="badge success">Đáp án đúng</span>
                ) : isSelected ? (
                  <span className="badge danger">Bạn đã chọn</span>
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>

      {detail.feedbackReleased ? (
        <section className="feedback success stack">
          <strong>Lời giải &amp; gợi ý (phiên bản v{detail.versionNo})</strong>
          {detail.explanation ? (
            <p>{detail.explanation}</p>
          ) : (
            <p className="muted small">
              Câu hỏi này chưa có lời giải chi tiết.
            </p>
          )}
          {detail.hint ? (
            <p className="muted small">
              <strong>Gợi ý:</strong> {detail.hint}
            </p>
          ) : null}
        </section>
      ) : (
        <section className="feedback warning">
          <strong>Lời giải đang tạm khóa.</strong>{' '}
          {detail.feedbackReleaseAt
            ? `Đáp án đúng và lời giải sẽ mở từ ${formatDateTime(detail.feedbackReleaseAt)}.`
            : 'Đáp án đúng và lời giải chưa được công bố cho lượt thi này.'}
        </section>
      )}

      <section
        className="card stack mistakes-reason-box"
        aria-label="Nguyên nhân sai do học sinh tự chọn"
      >
        <h3>Nguyên nhân sai (bạn tự chọn)</h3>
        <p className="muted small">
          Hệ thống không tự kết luận nguyên nhân sai. Bạn có thể chọn nhanh một
          gợi ý bên dưới hoặc tự ghi chú ngắn để ôn tập hiệu quả hơn.
        </p>
        <div
          className="row wrap"
          role="group"
          aria-label="Gợi ý nguyên nhân sai"
        >
          {REASON_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              className={`button small ${reasonDraft.trim() === preset ? 'primary' : 'soft'}`}
              aria-pressed={reasonDraft.trim() === preset}
              disabled={reasonMutation.isPending}
              onClick={() => {
                setReasonDraft(preset);
                setReasonError(null);
                setReasonMessage(null);
              }}
            >
              {preset}
            </button>
          ))}
        </div>
        <label className="stack small" htmlFor={reasonInputId}>
          <span>
            Ghi chú nguyên nhân sai (tối đa {MAX_REASON_LENGTH} ký tự)
          </span>
          <textarea
            id={reasonInputId}
            className="mistakes-textarea"
            rows={2}
            maxLength={MAX_REASON_LENGTH}
            disabled={reasonMutation.isPending}
            value={reasonDraft}
            placeholder="Ví dụ: Đọc thiếu từ phủ định trong câu hỏi…"
            onChange={(e) => {
              setReasonDraft(e.target.value);
              setReasonError(null);
              setReasonMessage(null);
            }}
          />
        </label>
        <div className="row wrap">
          <button
            type="button"
            className="button primary"
            disabled={reasonMutation.isPending}
            onClick={handleSaveReason}
          >
            {reasonMutation.isPending ? 'Đang lưu…' : 'Lưu nguyên nhân'}
          </button>
          {detail.mistakeReason ? (
            <button
              type="button"
              className="button soft"
              disabled={reasonMutation.isPending}
              onClick={handleClearReason}
            >
              Xóa nguyên nhân
            </button>
          ) : null}
        </div>
        {reasonMessage ? (
          <p className="feedback success small" role="status">
            {reasonMessage}
          </p>
        ) : null}
        {reasonError ? (
          <p className="feedback warning small" role="alert">
            {reasonError}
          </p>
        ) : null}
      </section>

      <section className="stack" aria-label="Câu hỏi tương tự cùng chuyên đề">
        <h3>Câu hỏi tương tự gợi ý</h3>
        {detail.similarNotice ? (
          <p className="muted small">{detail.similarNotice}</p>
        ) : null}
        {detail.similarQuestions.length === 0 ? (
          <p className="muted small">
            Chưa có câu hỏi tương tự đã xuất bản khác trong chuyên đề này.
          </p>
        ) : (
          <ul className="mistakes-similar-list">
            {detail.similarQuestions.map((sim) => (
              <li key={sim.questionId} className="card mistakes-similar-item">
                <div className="row wrap">
                  <span className="badge primary">{sim.topicName}</span>
                  <span className={`badge ${difficultyTone(sim.difficulty)}`}>
                    {difficultyLabel(sim.difficulty)}
                  </span>
                  {sim.everWrong ? (
                    <span className="badge danger">Đã từng sai</span>
                  ) : !sim.hasAttempted ? (
                    <span className="badge success">Chưa làm</span>
                  ) : null}
                </div>
                <p className="small">{sim.contentExcerpt}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function MistakeDetailModal({
  userId,
  questionId,
  onClose,
  onReasonUpdated,
  activeUserIdRef,
}: {
  userId: string;
  questionId: string;
  onClose: () => void;
  onReasonUpdated: () => void;
  activeUserIdRef: MutableRefObject<string>;
}) {
  const detailQuery = useQuery(mistakeDetailQueryOptions(userId, questionId));

  return (
    <Modal title="Chi tiết lỗi sai" onClose={onClose}>
      {detailQuery.isPending ? (
        <p className="muted" role="status">
          Đang tải đúng phiên bản câu hỏi đã sai…
        </p>
      ) : detailQuery.isError ? (
        <div className="stack" role="alert">
          <p>{failureMessage(mistakesFailureKind(detailQuery.error))}</p>
          <div className="row wrap">
            {mistakesFailureKind(detailQuery.error) === 'unauthorized' ? (
              <Link className="button primary" to="/login">
                Đăng nhập lại
              </Link>
            ) : (
              <button
                type="button"
                className="button primary"
                onClick={() => detailQuery.refetch()}
              >
                Thử lại
              </button>
            )}
            <button type="button" className="button" onClick={onClose}>
              Đóng
            </button>
          </div>
        </div>
      ) : (
        <MistakeDetailBody
          key={detailQuery.data.questionId}
          userId={userId}
          detail={detailQuery.data}
          onReasonUpdated={onReasonUpdated}
          activeUserIdRef={activeUserIdRef}
        />
      )}
    </Modal>
  );
}

export function MistakeRowCard({
  item,
  onOpen,
}: {
  item: MistakeListItem;
  onOpen: (questionId: string) => void;
}) {
  return (
    <article className="card mistake mistakes-card">
      <Symbol
        icon={item.resolvedAt ? 'check' : 'alert'}
        tone={item.resolvedAt ? 'success' : 'danger'}
      />
      <div className="stack mistakes-card-body">
        <div className="row wrap">
          <span className="badge primary">
            {item.topicName ?? item.subjectName}
          </span>
          <span className={`badge ${difficultyTone(item.difficulty)}`}>
            {difficultyLabel(item.difficulty)}
          </span>
          <span className="badge danger">Sai {item.wrongCount} lần</span>
          {item.resolvedAt ? (
            <span className="badge success">Đã khắc phục</span>
          ) : (
            <span className="badge warning">Cần ôn</span>
          )}
          {item.resolvedAt && item.isDue ? (
            <span className="badge energy">Đến hạn ôn</span>
          ) : null}
        </div>
        <p className="mistakes-excerpt">{item.contentExcerpt}</p>
        <p className="muted small">
          {item.subjectName} · Phiên bản v{item.versionNo} · Sai gần nhất:{' '}
          {formatDateTime(item.lastWrongAt)}
          {item.nextReviewAt
            ? ` · Ôn tiếp: ${formatDateTime(item.nextReviewAt)}`
            : ''}
        </p>
        {item.mistakeReason ? (
          <p className="small mistakes-saved-reason">
            <strong>Nguyên nhân bạn chọn:</strong> {item.mistakeReason}
          </p>
        ) : null}
      </div>
      <button
        type="button"
        className="button soft"
        aria-label={`Xem chi tiết lỗi sai ${item.topicName ?? item.subjectName} phiên bản v${item.versionNo}: ${item.contentExcerpt.slice(0, 40)}`}
        onClick={() => onOpen(item.questionId)}
      >
        Xem chi tiết
      </button>
    </article>
  );
}

function MistakesContent({ userId }: { userId: string }) {
  const activeUserIdRef = useRef(userId);
  const [subjectId, setSubjectId] = useState('');
  const [topicId, setTopicId] = useState('');
  const [status, setStatus] = useState<MistakeStatusFilter>('all');
  const [minWrongCount, setMinWrongCount] = useState(1);
  const [sort, setSort] = useState<MistakeSort>('last_wrong_desc');
  const [offset, setOffset] = useState(0);
  const [selectedQuestionId, setSelectedQuestionId] = useState<string | null>(
    null,
  );

  useEffect(() => {
    activeUserIdRef.current = userId;
    return () => {
      activeUserIdRef.current = '';
    };
  }, [userId]);

  const filters: ListMistakesQuery = {
    ...(subjectId ? { subjectId } : {}),
    ...(topicId ? { topicId } : {}),
    status,
    minWrongCount,
    sort,
    limit: PAGE_SIZE,
    offset,
  };

  const subjectsQuery = useQuery(mistakeSubjectsQueryOptions(userId));
  const topicsQuery = useQuery({
    ...mistakeSubjectTopicsQueryOptions(userId, subjectId),
    enabled: Boolean(subjectId),
  });
  const listQuery = useQuery(mistakesListQueryOptions(userId, filters));

  const total = listQuery.data?.total ?? 0;
  const items = listQuery.data?.items ?? [];
  const startIndex = total === 0 ? 0 : offset + 1;
  const endIndex = Math.min(total, offset + items.length);

  return (
    <div className="page mistakes-page">
      <PageHeader
        title="Sổ tay lỗi sai"
        description="Xem lại đúng phiên bản câu hỏi đã sai, tự ghi nhận nguyên nhân và luyện câu tương tự."
      >
        {listQuery.data ? (
          <span className="badge primary">{total} câu sai đã công bố</span>
        ) : null}
      </PageHeader>

      <section className="card mistakes-filters" aria-label="Bộ lọc lỗi sai">
        <label className="mistakes-filter-field">
          <span className="small muted">Phần thi</span>
          <select
            aria-label="Lọc lỗi sai theo phần thi"
            value={subjectId}
            onChange={(e) => {
              setSubjectId(e.target.value);
              setTopicId('');
              setOffset(0);
            }}
          >
            <option value="">Tất cả phần thi</option>
            {(subjectsQuery.data?.items ?? []).map((subj) => (
              <option key={subj.id} value={subj.id}>
                {subj.name}
              </option>
            ))}
          </select>
        </label>

        <label className="mistakes-filter-field">
          <span className="small muted">Chuyên đề</span>
          <select
            aria-label="Lọc lỗi sai theo chuyên đề"
            value={topicId}
            disabled={!subjectId || topicsQuery.isPending}
            onChange={(e) => {
              setTopicId(e.target.value);
              setOffset(0);
            }}
          >
            <option value="">
              {!subjectId
                ? 'Chọn phần thi trước'
                : topicsQuery.isPending
                  ? 'Đang tải chuyên đề…'
                  : 'Tất cả chuyên đề'}
            </option>
            {(topicsQuery.data?.items ?? []).map((topic) => (
              <option key={topic.id} value={topic.id}>
                {topic.name}
              </option>
            ))}
          </select>
        </label>

        <label className="mistakes-filter-field">
          <span className="small muted">Trạng thái</span>
          <select
            aria-label="Lọc lỗi sai theo trạng thái"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as MistakeStatusFilter);
              setOffset(0);
            }}
          >
            <option value="all">Tất cả trạng thái</option>
            <option value="unresolved">Chưa khắc phục</option>
            <option value="resolved">Đã khắc phục</option>
            <option value="due">Cần ôn ngay</option>
          </select>
        </label>

        <label className="mistakes-filter-field">
          <span className="small muted">Số lần sai tối thiểu</span>
          <select
            aria-label="Lọc lỗi sai theo số lần sai tối thiểu"
            value={String(minWrongCount)}
            onChange={(e) => {
              setMinWrongCount(Number(e.target.value));
              setOffset(0);
            }}
          >
            <option value="1">Từ 1 lần trở lên</option>
            <option value="2">Từ 2 lần trở lên</option>
            <option value="3">Từ 3 lần trở lên</option>
          </select>
        </label>

        <label className="mistakes-filter-field">
          <span className="small muted">Sắp xếp</span>
          <select
            aria-label="Sắp xếp danh sách lỗi sai"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value as MistakeSort);
              setOffset(0);
            }}
          >
            <option value="last_wrong_desc">Mới sai gần nhất</option>
            <option value="wrong_count_desc">Sai nhiều nhất</option>
            <option value="next_review_asc">Sắp đến hạn ôn</option>
          </select>
        </label>
      </section>

      {subjectsQuery.isError || (subjectId && topicsQuery.isError) ? (
        <section className="card row wrap between" role="alert">
          <span className="small">
            Không thể tải đầy đủ danh sách phần thi hoặc chuyên đề cho bộ lọc.
          </span>
          <button
            type="button"
            className="button soft"
            onClick={() => {
              if (subjectsQuery.isError) void subjectsQuery.refetch();
              if (subjectId && topicsQuery.isError) void topicsQuery.refetch();
            }}
          >
            <Icon name="refresh" size={16} /> Tải lại bộ lọc
          </button>
        </section>
      ) : null}

      {listQuery.isPending ? (
        <section className="card" role="status">
          <p className="muted">Đang tải danh sách lỗi sai…</p>
        </section>
      ) : listQuery.isError ? (
        <section className="card stack" role="alert">
          <p>{failureMessage(mistakesFailureKind(listQuery.error))}</p>
          <div className="row wrap">
            {mistakesFailureKind(listQuery.error) === 'unauthorized' ? (
              <Link className="button primary" to="/login">
                Đăng nhập lại
              </Link>
            ) : (
              <button
                type="button"
                className="button primary"
                onClick={() => listQuery.refetch()}
              >
                <Icon name="refresh" size={16} /> Thử lại
              </button>
            )}
          </div>
        </section>
      ) : items.length === 0 ? (
        <section className="card stack" role="status">
          <h2>
            {offset > 0 && total > 0
              ? 'Trang này không còn dữ liệu'
              : 'Chưa có câu sai phù hợp bộ lọc'}
          </h2>
          <p className="muted">
            {offset > 0 && total > 0
              ? 'Danh sách đã thay đổi. Quay về trang đầu để tiếp tục xem.'
              : 'Khi bạn hoàn thành bài luyện tập hoặc đề thi đã công bố điểm, các câu trả lời sai sẽ tự động xuất hiện tại đây để bạn ôn lại.'}
          </p>
          <div className="row wrap">
            {offset > 0 && total > 0 ? (
              <button
                type="button"
                className="button primary"
                onClick={() => setOffset(0)}
              >
                Quay về trang đầu
              </button>
            ) : (
              <Link className="button soft" to="/exam">
                Đi tới Luyện đề
              </Link>
            )}
          </div>
        </section>
      ) : (
        <>
          <div className="stack" aria-label="Danh sách câu sai">
            {items.map((item) => (
              <MistakeRowCard
                key={item.questionId}
                item={item}
                onOpen={(qId) => setSelectedQuestionId(qId)}
              />
            ))}
          </div>

          <nav
            className="between mistakes-pagination"
            aria-label="Phân trang lỗi sai"
          >
            <span className="muted small">
              Hiển thị {startIndex}–{endIndex} / {total} câu sai
            </span>
            <div className="row">
              <button
                type="button"
                className="button soft"
                disabled={offset <= 0}
                onClick={() =>
                  setOffset((prev) => Math.max(0, prev - PAGE_SIZE))
                }
              >
                Trang trước
              </button>
              <button
                type="button"
                className="button soft"
                disabled={offset + PAGE_SIZE >= total}
                onClick={() => setOffset((prev) => prev + PAGE_SIZE)}
              >
                Trang sau
              </button>
            </div>
          </nav>
        </>
      )}

      {selectedQuestionId ? (
        <MistakeDetailModal
          key={selectedQuestionId}
          userId={userId}
          questionId={selectedQuestionId}
          onClose={() => setSelectedQuestionId(null)}
          onReasonUpdated={() => {
            void listQuery.refetch();
          }}
          activeUserIdRef={activeUserIdRef}
        />
      ) : null}
    </div>
  );
}

export function MistakesPage() {
  const { account } = useOutletContext<AppOutletContext>();

  if (account === undefined) {
    return (
      <div className="page">
        <PageHeader title="Sổ tay lỗi sai" />
        <section className="card" role="status">
          <p className="muted">Đang kiểm tra phiên đăng nhập…</p>
        </section>
      </div>
    );
  }

  if (!account?.userId) {
    return (
      <div className="page">
        <PageHeader
          title="Sổ tay lỗi sai"
          description="Đăng nhập để xem lại các câu bạn đã làm sai, ghi chú nguyên nhân và luyện câu tương tự."
        />
        <section className="card stack">
          <p className="muted">
            Mọi lỗi sai đều giữ nguyên đúng phiên bản câu hỏi lúc làm bài và chỉ
            hiển thị theo chính sách công bố kết quả.
          </p>
          <div className="row wrap">
            <Link className="button primary" to="/login">
              Đăng nhập <Icon name="arrowRight" size={16} />
            </Link>
          </div>
        </section>
      </div>
    );
  }

  return <MistakesContent key={account.userId} userId={account.userId} />;
}
