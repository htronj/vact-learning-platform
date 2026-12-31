import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import type {
  PersistedRecommendation,
  StudentStudyPlanResponse,
  StudyPlanItem,
  StudyPlanItemStatus,
  StudyPlanTaskType,
} from '@vact/contracts';
import { Link, useOutletContext } from 'react-router';
import { Icon } from '../../components/icon';
import type { AppOutletContext } from '../../layouts/app-layout';
import { readAccessToken } from '../auth/access-token';
import { isSubjectCode } from '../curriculum/topic-route';
import { PageHeader, Progress } from '../workspace/workspace';
import {
  generateMyStudyPlan,
  studentStudyPlanQueryKey,
  studentStudyPlanQueryOptions,
  studyPlanFailureKind,
  type StudyPlanFailure,
} from './study-plan-api';

const taskTypeLabels: Record<StudyPlanTaskType, string> = {
  theory: 'Lý thuyết',
  practice: 'Luyện câu',
  review: 'Tổng hợp',
  retest: 'Kiểm tra lại',
};

const taskTypeTones: Record<StudyPlanTaskType, string> = {
  theory: 'primary',
  practice: 'energy',
  review: 'warning',
  retest: 'success',
};

const itemStatusLabels: Record<StudyPlanItemStatus, string> = {
  pending: 'Chưa làm',
  in_progress: 'Đang làm',
  completed: 'Hoàn thành',
  skipped: 'Bỏ qua',
};

const recTypeLabels: Record<
  PersistedRecommendation['recommendationType'],
  string
> = {
  priority: 'Ưu tiên cao',
  normal: 'Cần ôn tập',
  maintain: 'Duy trì',
  diagnostic: 'Chẩn đoán',
};

const recTypeTones: Record<
  PersistedRecommendation['recommendationType'],
  string
> = {
  priority: 'danger',
  normal: 'warning',
  maintain: 'success',
  diagnostic: 'primary',
};

const vietnameseNumber = new Intl.NumberFormat('vi-VN');
const vietnamDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function formatIsoDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function formatDayHeading(isoDate: string, dayIndex: number): string {
  return `Ngày ${dayIndex + 1} · ${formatIsoDate(isoDate)}`;
}

export function computeVietnamCountdownDays(
  examDate: string | null,
  serverNow: string,
  timeZone = 'Asia/Ho_Chi_Minh',
): number | null {
  if (!examDate) return null;
  const nowObj = new Date(serverNow);
  if (Number.isNaN(nowObj.getTime())) return null;
  let formatter = vietnamDateFormatter;
  const trimmedZone = timeZone?.trim();
  if (trimmedZone && trimmedZone !== 'Asia/Ho_Chi_Minh') {
    try {
      formatter = new Intl.DateTimeFormat('en-CA', {
        timeZone: trimmedZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      });
    } catch {
      formatter = vietnamDateFormatter;
    }
  }
  const todayLocal = formatter.format(nowObj);
  const targetMs = Date.parse(`${examDate}T00:00:00Z`);
  const todayMs = Date.parse(`${todayLocal}T00:00:00Z`);
  if (Number.isNaN(targetMs) || Number.isNaN(todayMs)) return null;
  return Math.ceil((targetMs - todayMs) / 86_400_000);
}

function resolveItemHref(item: StudyPlanItem): string {
  if (!isSubjectCode(item.subjectCode)) return '/learn';
  if (item.lessonId) {
    return `/learn/${item.subjectCode}/${item.topicId}/lessons/${item.lessonId}`;
  }
  return `/learn/${item.subjectCode}/${item.topicId}`;
}

function resolveRecommendationHref(rec: PersistedRecommendation): string {
  if (!isSubjectCode(rec.subjectCode)) return '/learn';
  return `/learn/${rec.subjectCode}/${rec.topicId}`;
}

function groupItemsByDate(
  items: readonly StudyPlanItem[],
): Array<{ date: string; items: StudyPlanItem[] }> {
  const grouped = new Map<string, StudyPlanItem[]>();
  for (const item of items) {
    const existing = grouped.get(item.scheduledDate);
    if (existing) {
      existing.push(item);
    } else {
      grouped.set(item.scheduledDate, [item]);
    }
  }
  return Array.from(grouped.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, dayItems]) => ({ date, items: dayItems }));
}

function GenerateFailureAlert({ failure }: { failure: StudyPlanFailure }) {
  return (
    <section className="card stack" role="alert">
      <p>
        {failure === 'unauthorized'
          ? 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để tạo lộ trình.'
          : failure === 'forbidden'
            ? 'Tài khoản của bạn chưa được cấp quyền tạo lộ trình học tập.'
            : 'Không thể tạo lộ trình mới lúc này. Vui lòng thử lại sau ít phút.'}
      </p>
      {failure === 'unauthorized' ? (
        <div className="row wrap">
          <Link className="button small primary" to="/login">
            Đăng nhập lại
          </Link>
        </div>
      ) : null}
    </section>
  );
}

export function StudentRoadmapView({
  data,
  onGenerate,
  isGenerating = false,
  generateFailure = null,
  generateSucceeded = false,
}: {
  data: StudentStudyPlanResponse;
  onGenerate?: () => void;
  isGenerating?: boolean;
  generateFailure?: StudyPlanFailure | null;
  generateSucceeded?: boolean;
}) {
  const { plan, recommendations, settings, serverNow } = data;
  const daysRemaining = computeVietnamCountdownDays(
    settings.examDate,
    serverNow,
    settings.timeZone,
  );
  const totalItems = plan?.items.length ?? 0;
  const completedItems =
    plan?.items.filter((item) => item.status === 'completed').length ?? 0;
  const progressPercent =
    totalItems > 0 ? Math.round((completedItems / totalItems) * 100) : 0;
  const groupedDays = plan ? groupItemsByDate(plan.items) : [];

  return (
    <div className="page" aria-busy={isGenerating}>
      <PageHeader
        title="Lộ trình của tôi"
        description="Theo dõi mốc học tập 7 ngày, mục tiêu cá nhân và lý do đề xuất cho từng nhiệm vụ."
      >
        <div className="row wrap">
          {onGenerate ? (
            <button
              type="button"
              className="button primary"
              onClick={onGenerate}
              disabled={isGenerating}
            >
              <Icon name="refresh" size={16} />
              {isGenerating
                ? 'Đang tạo lộ trình…'
                : plan
                  ? 'Tạo lại lộ trình 7 ngày'
                  : 'Tạo lộ trình 7 ngày'}
            </button>
          ) : null}
        </div>
      </PageHeader>

      {generateFailure ? (
        <GenerateFailureAlert failure={generateFailure} />
      ) : null}

      {generateSucceeded && !generateFailure ? (
        <section className="card" role="status">
          <p>Đã cập nhật lộ trình học tập 7 ngày mới nhất.</p>
        </section>
      ) : null}

      <section className="grid-two" aria-label="Mục tiêu và mốc học tập">
        <article className="card stack">
          <div className="between wrap">
            <h2>Mục tiêu ôn tập</h2>
            <span className="badge primary">
              <Icon name="flag" size={14} />{' '}
              {settings.targetScore !== null
                ? `${vietnameseNumber.format(Math.round(settings.targetScore))} điểm`
                : 'Chưa đặt mục tiêu'}
            </span>
          </div>
          <div className="stack">
            <div className="between wrap">
              <span className="muted">Ngày thi dự kiến</span>
              <strong>
                {settings.examDate
                  ? `${formatIsoDate(settings.examDate)}${
                      daysRemaining !== null
                        ? daysRemaining > 0
                          ? ` (còn ${daysRemaining} ngày)`
                          : daysRemaining === 0
                            ? ' (hôm nay)'
                            : ' (đã qua)'
                        : ''
                    }`
                  : 'Chưa thiết lập'}
              </strong>
            </div>
            <div className="between wrap">
              <span className="muted">Thời lượng mỗi ngày</span>
              <strong>
                {settings.dailyStudyMinutes !== null
                  ? `${settings.dailyStudyMinutes} phút/ngày`
                  : 'Mặc định 45 phút/ngày'}
              </strong>
            </div>
          </div>
        </article>

        <article className="card stack">
          <div className="between wrap">
            <h2>Tiến độ lộ trình hiện tại</h2>
            {plan ? (
              <span className="badge">
                {formatIsoDate(plan.startDate)} – {formatIsoDate(plan.endDate)}
              </span>
            ) : (
              <span className="badge">Chưa có lộ trình</span>
            )}
          </div>
          {plan ? (
            <div className="stack">
              <div className="between wrap">
                <strong>{plan.title}</strong>
                <span className="muted small">
                  {completedItems}/{totalItems} nhiệm vụ
                </span>
              </div>
              <Progress
                value={progressPercent}
                label={`Tiến độ ${plan.title}`}
              />
              <p className="muted small">
                Ưu tiên chuyên đề nắm vững thấp, quan trọng cao và lâu chưa ôn
                tập.
              </p>
            </div>
          ) : (
            <p className="muted">
              Bạn chưa có lộ trình 7 ngày đang hoạt động. Bấm &ldquo;Tạo lộ
              trình 7 ngày&rdquo; để hệ thống sắp xếp nhiệm vụ theo dữ liệu học
              tập hiện tại.
            </p>
          )}
        </article>
      </section>

      {!plan || plan.items.length === 0 ? (
        <section className="card stack" aria-labelledby="roadmap-empty-heading">
          <h2 id="roadmap-empty-heading">Chưa có nhiệm vụ trong lộ trình</h2>
          <p className="muted">
            Hệ thống sẽ tạo chu trình 7 ngày gồm lý thuyết, luyện câu, tổng hợp
            và kiểm tra lại, kèm lý do dễ đọc cho từng chuyên đề.
          </p>
          <div className="row wrap">
            {onGenerate ? (
              <button
                type="button"
                className="button primary"
                onClick={onGenerate}
                disabled={isGenerating}
              >
                <Icon name="map" size={16} />
                {isGenerating ? 'Đang tạo lộ trình…' : 'Tạo lộ trình 7 ngày'}
              </button>
            ) : null}
            <Link className="button soft" to="/learn">
              Học theo chuyên đề
            </Link>
            <Link className="button" to="/exam">
              Làm bài chẩn đoán
            </Link>
          </div>
        </section>
      ) : (
        <section className="stack" aria-labelledby="roadmap-schedule-heading">
          <div className="between wrap">
            <h2 id="roadmap-schedule-heading">Nhiệm vụ từng ngày</h2>
            <span className="muted small">
              {totalItems} nhiệm vụ trong {groupedDays.length} ngày
            </span>
          </div>
          <div className="stack">
            {groupedDays.map((group, dayIndex) => (
              <article className="card stack" key={group.date}>
                <div className="between wrap">
                  <h3>{formatDayHeading(group.date, dayIndex)}</h3>
                  <span className="badge">
                    <Icon name="calendar" size={14} /> {group.items.length}{' '}
                    nhiệm vụ
                  </span>
                </div>
                <div className="stack">
                  {group.items.map((item) => {
                    const dotClass = isSubjectCode(item.subjectCode)
                      ? `subject-dot ${item.subjectCode}`
                      : 'subject-dot';
                    const isLesson = Boolean(item.lessonId);
                    const actionLabel = isLesson
                      ? 'Mở bài học'
                      : 'Mở chuyên đề';
                    const ariaLabel = isLesson
                      ? `Mở bài học ${item.lessonTitle ?? item.topicName} – ${item.topicName}`
                      : `Mở chuyên đề ${item.topicName}`;
                    return (
                      <div
                        className="card stack"
                        key={item.id}
                        style={{ padding: '14px 16px' }}
                      >
                        <div className="between wrap">
                          <div className="row wrap">
                            <span
                              className={`badge ${taskTypeTones[item.taskType]}`}
                            >
                              {taskTypeLabels[item.taskType]}
                            </span>
                            <strong className="row">
                              <span className={dotClass} aria-hidden="true" />
                              {item.topicName}
                            </strong>
                            {item.lessonTitle ? (
                              <span className="muted small">
                                · {item.lessonTitle}
                              </span>
                            ) : null}
                          </div>
                          <div className="row wrap">
                            {item.targetQuestions > 0 ? (
                              <span className="badge">
                                {item.targetQuestions} câu
                              </span>
                            ) : null}
                            <span className="badge">
                              {itemStatusLabels[item.status]}
                            </span>
                          </div>
                        </div>
                        <p className="muted small">
                          <strong>Lý do đề xuất:</strong> {item.reason}
                        </p>
                        <div className="row wrap">
                          <Link
                            className="button small soft"
                            to={resolveItemHref(item)}
                            aria-label={ariaLabel}
                          >
                            {actionLabel} <Icon name="arrowRight" size={14} />
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {recommendations.length > 0 ? (
        <section
          className="card stack"
          aria-labelledby="roadmap-recommendations-heading"
        >
          <div className="between wrap">
            <h2 id="roadmap-recommendations-heading">Chuyên đề được ưu tiên</h2>
            <span className="muted small">
              Top {Math.min(recommendations.length, 6)} chuyên đề
            </span>
          </div>
          <div className="grid-two">
            {recommendations.slice(0, 6).map((rec) => {
              const dotClass = isSubjectCode(rec.subjectCode)
                ? `subject-dot ${rec.subjectCode}`
                : 'subject-dot';
              return (
                <article
                  className="card stack"
                  key={rec.id}
                  style={{ padding: '14px 16px' }}
                >
                  <div className="between wrap">
                    <strong className="row">
                      <span className={dotClass} aria-hidden="true" />
                      {rec.topicName}
                    </strong>
                    <span
                      className={`badge ${recTypeTones[rec.recommendationType]}`}
                    >
                      {recTypeLabels[rec.recommendationType]}
                    </span>
                  </div>
                  <p className="muted small">{rec.reason}</p>
                  <div className="between wrap">
                    {rec.priorityScore !== null ? (
                      <span className="muted small">
                        Điểm ưu tiên:{' '}
                        <strong>
                          {vietnameseNumber.format(rec.priorityScore)}/100
                        </strong>
                      </span>
                    ) : (
                      <span />
                    )}
                    <Link
                      className="button small soft"
                      to={resolveRecommendationHref(rec)}
                      aria-label={`Ôn chuyên đề ${rec.topicName}`}
                    >
                      Xem chuyên đề <Icon name="arrowRight" size={14} />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ) : null}
    </div>
  );
}

function RoadmapContent({ userId }: { userId: string }) {
  const queryClient = useQueryClient();
  const activeUserIdRef = useRef(userId);

  useEffect(() => {
    activeUserIdRef.current = userId;
    return () => {
      activeUserIdRef.current = '';
    };
  }, [userId]);

  const query = useQuery({
    ...studentStudyPlanQueryOptions(userId),
    enabled: Boolean(userId),
  });

  const generateMutation = useMutation({
    mutationFn: (requestUserId: string) =>
      generateMyStudyPlan(() => readAccessToken(requestUserId)),
    onSuccess: (nextData, requestUserId) => {
      if (activeUserIdRef.current !== requestUserId) return;
      queryClient.setQueryData(
        studentStudyPlanQueryKey(requestUserId),
        nextData,
      );
    },
  });

  if (query.isPending) {
    return (
      <div className="page">
        <PageHeader title="Lộ trình của tôi" />
        <section className="card" role="status">
          <p className="muted">Đang tải lộ trình học tập…</p>
        </section>
      </div>
    );
  }

  if (query.isError) {
    const failure = studyPlanFailureKind(query.error);
    return (
      <div className="page">
        <PageHeader title="Lộ trình của tôi" />
        <section className="card stack" role="alert">
          <p>
            {failure === 'unauthorized'
              ? 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
              : failure === 'forbidden'
                ? 'Tài khoản của bạn chưa được cấp quyền truy cập lộ trình học tập.'
                : 'Không thể tải lộ trình lúc này. Vui lòng thử lại.'}
          </p>
          <div className="row wrap">
            {failure === 'unauthorized' ? (
              <Link className="button primary" to="/login">
                Đăng nhập lại
              </Link>
            ) : (
              <>
                <button
                  type="button"
                  className="button primary"
                  onClick={() => query.refetch()}
                >
                  <Icon name="refresh" size={16} /> Thử lại
                </button>
                {failure === 'forbidden' ? (
                  <Link className="button" to="/">
                    Về trang chủ
                  </Link>
                ) : null}
              </>
            )}
          </div>
        </section>
      </div>
    );
  }

  return (
    <StudentRoadmapView
      data={query.data}
      isGenerating={generateMutation.isPending}
      generateFailure={
        generateMutation.isError
          ? studyPlanFailureKind(generateMutation.error)
          : null
      }
      generateSucceeded={generateMutation.isSuccess}
      onGenerate={() => generateMutation.mutate(userId)}
    />
  );
}

export function RoadmapPage() {
  const { account } = useOutletContext<AppOutletContext>();

  if (account === undefined) {
    return (
      <div className="page">
        <PageHeader title="Lộ trình của tôi" />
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
          title="Lộ trình của tôi"
          description="Đăng nhập để xem và tạo lộ trình ôn tập cá nhân hóa 7 ngày."
        />
        <section className="card stack">
          <p className="muted">
            Hệ thống sẽ cá nhân hóa nhiệm vụ học tập theo mục tiêu điểm, ngày
            thi dự kiến và lịch sử luyện tập của riêng bạn.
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

  return <RoadmapContent key={account.userId} userId={account.userId} />;
}
