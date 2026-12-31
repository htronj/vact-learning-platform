import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type {
  AttemptStatus,
  DashboardRecentActivityItem,
  StudentDashboardResponse,
} from '@vact/contracts';
import { Link, useOutletContext } from 'react-router';
import { Icon } from '../../components/icon';
import { MasteryBadge } from '../../components/mastery-badge';
import type { AppOutletContext } from '../../layouts/app-layout';
import { AnalyticsChartsSection } from '../analytics/analytics-charts';
import {
  dashboardFailureKind,
  studentDashboardQueryOptions,
} from '../analytics/dashboard-api';
import { isSubjectCode } from '../curriculum/topic-route';
import { PageHeader, Progress, subjects, Symbol } from './workspace';

const vietnameseNumber = new Intl.NumberFormat('vi-VN');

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

const modeLabels: Record<DashboardRecentActivityItem['mode'], string> = {
  EXAM: 'Thi thử',
  TOPIC_PRACTICE: 'Luyện chuyên đề',
  CUSTOM_PRACTICE: 'Luyện tự chọn',
  WEAK_TOPIC: 'Ôn điểm yếu',
  MISTAKE_REVIEW: 'Ôn lỗi sai',
  DIAGNOSTIC: 'Chẩn đoán',
};

function formatScore(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return Number.isInteger(value)
    ? vietnameseNumber.format(value)
    : vietnameseNumber.format(Number(value.toFixed(2)));
}

function formatDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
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

function formatRemaining(expiresAt: string, serverNow: string): string | null {
  const end = Date.parse(expiresAt);
  const now = Date.parse(serverNow);
  if (Number.isNaN(end) || Number.isNaN(now)) return null;
  const seconds = Math.max(0, Math.ceil((end - now) / 1000));
  if (seconds === 0) return 'Đã hết giờ';
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const restMinutes = minutes % 60;
  if (hours > 0) return `Còn ${hours} giờ ${restMinutes} phút`;
  if (minutes > 0) return `Còn ${minutes} phút`;
  return `Còn ${seconds} giây`;
}

function computeCountdownDays(
  examDate: string | null,
  serverNow: string,
): number | null {
  if (!examDate) return null;
  const nowDate = serverNow.slice(0, 10);
  const targetMs = Date.parse(`${examDate}T00:00:00Z`);
  const todayMs = Date.parse(`${nowDate}T00:00:00Z`);
  if (Number.isNaN(targetMs) || Number.isNaN(todayMs)) return null;
  return Math.ceil((targetMs - todayMs) / 86_400_000);
}

function formatStudyTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0 phút';
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const restMinutes = minutes % 60;
  if (hours > 0) return `${hours} giờ ${restMinutes} phút`;
  return `${Math.max(1, minutes)} phút`;
}

function formatRecentActivityScore(item: DashboardRecentActivityItem): string {
  if (item.status === 'IN_PROGRESS') return 'Đang làm';
  if (item.status === 'SUBMITTED' && item.rawScore === null) return 'Đang chấm';
  if (item.rawScore === null) return 'Chờ công bố điểm';
  return `${formatScore(item.rawScore)} / ${formatScore(item.maxScore)} điểm`;
}

function resolveSubjectHref(code: string): string {
  return isSubjectCode(code) ? `/learn/${code}` : '/learn';
}

function resolveSubjectDotClass(code: string): string {
  return isSubjectCode(code) ? `subject-dot ${code}` : 'subject-dot';
}

function TodayTasksCard() {
  return (
    <section className="card" aria-labelledby="dashboard-tasks-heading">
      <div className="between wrap">
        <h2 id="dashboard-tasks-heading">Nhiệm vụ hôm nay</h2>
        <span className="badge">Sprint 7</span>
      </div>
      <div className="stack" style={{ marginTop: '12px' }}>
        <p className="muted">
          Chưa có nhiệm vụ được giao cho hôm nay. Lộ trình ôn tập cá nhân hóa
          theo từng ngày sẽ được mở ở Sprint 7.
        </p>
        <div className="row wrap">
          <Link className="button small soft" to="/exam">
            Chọn đề luyện tập <Icon name="arrowRight" size={15} />
          </Link>
          <Link className="button small" to="/learn">
            Học theo chuyên đề
          </Link>
        </div>
      </div>
    </section>
  );
}

function CountdownBadge({
  examDate,
  serverNow,
}: {
  examDate: string | null;
  serverNow: string;
}) {
  if (!examDate) {
    return (
      <span className="badge">
        <Icon name="calendar" size={15} /> Chưa đặt ngày thi
      </span>
    );
  }
  const days = computeCountdownDays(examDate, serverNow);
  return (
    <span className="badge primary">
      <Icon name="calendar" size={15} />
      {days === null
        ? ''
        : days > 0
          ? `Còn ${days} ngày · `
          : days === 0
            ? 'Hôm nay · '
            : 'Đã qua ngày thi · '}
      <time dateTime={examDate}>{formatDate(examDate)}</time>
    </span>
  );
}

function DashboardOnboarding({
  accountName,
  data,
}: {
  accountName?: string | null;
  data: StudentDashboardResponse;
}) {
  return (
    <div className="page dashboard">
      <PageHeader
        title={accountName ? `Chào ${accountName}` : 'Tổng quan học tập'}
        description="Bắt đầu hành trình ôn thi V-ACT bằng một bài kiểm tra đầu vào để đo năng lực nền."
      >
        <div className="row wrap">
          <span className="badge energy">
            <Icon name="flame" size={15} />
            {data.summary.streakDays} ngày liên tiếp
          </span>
          <CountdownBadge
            examDate={data.settings.examDate}
            serverNow={data.serverNow}
          />
        </div>
      </PageHeader>

      <section
        className="hero card"
        aria-labelledby="dashboard-onboarding-heading"
      >
        <span className="badge hero-badge">Chưa có dữ liệu học tập</span>
        <h2 id="dashboard-onboarding-heading">
          Làm bài đầu vào để xác định lộ trình ôn tập
        </h2>
        <p>
          Bạn chưa hoàn thành lượt luyện tập hoặc thi thử nào. Hãy làm một đề
          chẩn đoán hoặc bắt đầu ôn tập theo từng chuyên đề để hệ thống ghi nhận
          <strong> Điểm mô phỏng</strong> và độ thành thạo.
        </p>
        <div className="row wrap hero-actions">
          <Link className="button white" to="/exam">
            Làm bài đầu vào <Icon name="arrowRight" size={16} />
          </Link>
          <Link className="button ghost" to="/learn">
            Khám phá 4 phần thi
          </Link>
        </div>
      </section>

      <div className="grid-two">
        <section className="card" aria-labelledby="onboarding-steps-heading">
          <h2 id="onboarding-steps-heading">3 bước bắt đầu nhanh</h2>
          <div className="step-list">
            <div className="step">
              <Symbol icon="clipboard" />
              <div>
                <strong>1. Làm bài đánh giá đầu vào</strong>
                <p className="muted small">
                  Đo mức điểm hiện tại và phát hiện phần cần ưu tiên.
                </p>
              </div>
              <Link className="button small soft" to="/exam">
                Bắt đầu
              </Link>
            </div>
            <div className="step">
              <Symbol icon="book" tone="science" />
              <div>
                <strong>2. Học theo bản đồ chuyên đề</strong>
                <p className="muted small">
                  Ôn lý thuyết, bài giảng và bài tập cho 4 phần thi.
                </p>
              </div>
              <Link className="button small" to="/learn">
                Mở
              </Link>
            </div>
            <div className="step">
              <Symbol icon="chart" />
              <div>
                <strong>3. Theo dõi tiến bộ tại trang chủ</strong>
                <p className="muted small">
                  Hệ thống tự cập nhật độ chính xác khi bạn có đủ dữ liệu.
                </p>
              </div>
              <Link className="button small" to="/exam/history">
                Lịch sử
              </Link>
            </div>
          </div>
        </section>

        <TodayTasksCard />
      </div>

      <section className="card" aria-labelledby="onboarding-subjects-heading">
        <div className="between wrap">
          <h2 id="onboarding-subjects-heading">4 phần thi V-ACT</h2>
          <span className="muted small">
            Mục tiêu:{' '}
            {data.settings.targetScore !== null
              ? `${formatScore(data.settings.targetScore)} điểm`
              : 'Chưa đặt mục tiêu'}
          </span>
        </div>
        <div className="competency-list">
          {data.subjects.map((subject) => (
            <div className="competency" key={subject.subjectId}>
              <div className="between wrap">
                <strong className="row">
                  <span className={resolveSubjectDotClass(subject.code)} />
                  {subject.name}
                </strong>
                <span className="row competency-meta">
                  <span className="badge">Chưa đủ dữ liệu</span>
                  <Link
                    className="text-link"
                    to={resolveSubjectHref(subject.code)}
                    aria-label={`Ôn ngay ${subject.name}`}
                  >
                    Ôn ngay
                  </Link>
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

/** Pure presentational dashboard view connected to GET /api/v1/analytics/dashboard. */
export function StudentDashboardView({
  accountName,
  data,
  chartsSlot,
}: {
  accountName?: string | null;
  data: StudentDashboardResponse;
  chartsSlot?: ReactNode;
}) {
  if (!data.hasData) {
    return <DashboardOnboarding accountName={accountName} data={data} />;
  }

  const {
    summary,
    settings,
    latestScore,
    highestScore,
    inProgressAttempt,
    strongTopics,
    weakTopics,
    recentActivity,
  } = data;

  const progressPercent =
    inProgressAttempt && inProgressAttempt.totalQuestions > 0
      ? Math.min(
          100,
          Math.max(
            0,
            Math.round(
              (inProgressAttempt.answeredCount /
                inProgressAttempt.totalQuestions) *
                100,
            ),
          ),
        )
      : 0;
  const remainingLabel = inProgressAttempt?.expiresAt
    ? formatRemaining(inProgressAttempt.expiresAt, data.serverNow)
    : null;

  const targetPercent =
    settings.targetScore !== null &&
    settings.targetScore > 0 &&
    latestScore !== null
      ? Math.min(
          100,
          Math.round((latestScore.rawScore / settings.targetScore) * 100),
        )
      : null;

  return (
    <div className="page dashboard">
      <PageHeader
        title={accountName ? `Chào ${accountName}` : 'Tổng quan học tập'}
        description={
          settings.targetScore !== null
            ? `Tiếp tục nhịp ôn tập hôm nay để chạm mục tiêu ${formatScore(settings.targetScore)} điểm V-ACT.`
            : 'Theo dõi kết quả, độ chính xác và tiến độ ôn tập V-ACT của bạn.'
        }
      >
        <div className="row wrap">
          <span className="badge energy">
            <Icon name="flame" size={15} />
            {summary.streakDays} ngày liên tiếp
          </span>
          <CountdownBadge
            examDate={settings.examDate}
            serverNow={data.serverNow}
          />
        </div>
      </PageHeader>

      <div className="dashboard-top">
        <section className="hero card" aria-labelledby="dashboard-hero-heading">
          {inProgressAttempt ? (
            <>
              <div className="between wrap">
                <span className="badge hero-badge">Đề đang làm dở</span>
                {remainingLabel && (
                  <span className="badge hero-time">
                    <Icon name="timer" size={15} /> {remainingLabel}
                  </span>
                )}
              </div>
              <h2 id="dashboard-hero-heading">
                {inProgressAttempt.examTitle ??
                  modeLabels[inProgressAttempt.mode]}
              </h2>
              <p>
                Đã trả lời{' '}
                <strong>
                  {inProgressAttempt.answeredCount}/
                  {inProgressAttempt.totalQuestions} câu
                </strong>{' '}
                ({progressPercent}%)
              </p>
              <Progress
                value={progressPercent}
                label="Tiến độ đề đang làm dở"
              />
              <div className="row wrap hero-actions">
                <Link
                  className="button white"
                  to={`/exam/${inProgressAttempt.attemptId}`}
                >
                  Tiếp tục làm bài <Icon name="arrowRight" size={16} />
                </Link>
                <Link className="button ghost" to="/exam/history">
                  Xem lịch sử làm bài
                </Link>
              </div>
            </>
          ) : (
            <>
              <span className="badge hero-badge">Không có đề đang làm dở</span>
              <h2 id="dashboard-hero-heading">
                Sẵn sàng cho lượt luyện tập tiếp theo
              </h2>
              <p>
                Hiện tại bạn không có lượt làm bài nào đang dở. Chọn một đề thi
                thử hoặc chuyên đề để tiếp tục tích lũy{' '}
                <strong>Điểm mô phỏng</strong>.
              </p>
              <div className="row wrap hero-actions">
                <Link className="button white" to="/exam">
                  Chọn đề luyện tập <Icon name="arrowRight" size={16} />
                </Link>
                <Link className="button ghost" to="/learn">
                  Học theo chuyên đề
                </Link>
              </div>
            </>
          )}
        </section>

        <section
          className="card score-card"
          aria-labelledby="dashboard-score-heading"
        >
          <div className="between wrap">
            <h2 id="dashboard-score-heading">Điểm mô phỏng gần nhất</h2>
            {highestScore && (
              <span className="badge success">
                Cao nhất: {formatScore(highestScore.rawScore)}
              </span>
            )}
          </div>
          {latestScore ? (
            <>
              <p className="score">
                {formatScore(latestScore.rawScore)}{' '}
                <span>/ {formatScore(latestScore.maxScore)}</span>
              </p>
              <p className="muted">
                Điểm mô phỏng · {latestScore.examTitle ?? 'Lượt đã chấm'}
              </p>
            </>
          ) : (
            <>
              <p className="score">
                — <span>chưa công bố</span>
              </p>
              <p className="muted">Chưa có điểm đã công bố để hiển thị.</p>
            </>
          )}

          <div className="between muted score-target">
            <span>Mục tiêu điểm</span>
            <strong>
              {settings.targetScore !== null
                ? latestScore
                  ? `${formatScore(latestScore.rawScore)} / ${formatScore(settings.targetScore)} điểm`
                  : `${formatScore(settings.targetScore)} điểm`
                : 'Chưa đặt mục tiêu điểm'}
            </strong>
          </div>
          {targetPercent !== null && (
            <Progress
              value={targetPercent}
              label="Tiến độ tới mục tiêu điểm"
              tone="success"
            />
          )}
          <div className="between score-footer">
            <span className="muted small">
              {settings.dailyStudyMinutes !== null
                ? `Mục tiêu: ${settings.dailyStudyMinutes} phút/ngày`
                : `Tổng thời gian: ${formatStudyTime(summary.totalStudySeconds)}`}
            </span>
            <Link className="text-link" to="/exam/history">
              Xem lịch sử <Icon name="arrowRight" size={15} />
            </Link>
          </div>
        </section>
      </div>

      <section className="grid-three" aria-label="Thống kê luyện tập tổng quan">
        <div className="card">
          <p className="muted small">Số câu đã luyện</p>
          <p className="score">
            {vietnameseNumber.format(summary.totalPracticedQuestions)}
          </p>
          <p className="muted small">
            Đúng {vietnameseNumber.format(summary.totalCorrect)} · Sai{' '}
            {vietnameseNumber.format(summary.totalWrong)} · Bỏ trống{' '}
            {vietnameseNumber.format(summary.totalBlank)}
          </p>
        </div>
        <div className="card">
          <p className="muted small">Tỷ lệ đúng tổng quát</p>
          <p className="score">
            {summary.overallAccuracy !== null
              ? `${formatScore(summary.overallAccuracy)}%`
              : 'Chưa đủ dữ liệu'}
          </p>
          <p className="muted small">
            Không tính câu bỏ trống vào mẫu số độ chính xác.
          </p>
        </div>
        <div className="card">
          <p className="muted small">Điểm cao nhất</p>
          <p className="score">
            {highestScore ? (
              <>
                {formatScore(highestScore.rawScore)}{' '}
                <span>/ {formatScore(highestScore.maxScore)}</span>
              </>
            ) : (
              '—'
            )}
          </p>
          <p className="muted small">
            {highestScore
              ? (highestScore.examTitle ?? 'Lượt đã công bố')
              : 'Chưa có lượt đã công bố điểm.'}
          </p>
        </div>
      </section>

      <div className="grid-two">
        <section
          className="card"
          aria-labelledby="dashboard-competency-heading"
        >
          <div className="between wrap">
            <h2 id="dashboard-competency-heading">Năng lực theo phần</h2>
            <span className="muted small">Dữ liệu đã công bố</span>
          </div>
          <div className="competency-list">
            {data.subjects.map((subject) => {
              const accuracy = subject.accuracy;
              const tone =
                accuracy === null
                  ? 'neutral'
                  : accuracy >= 80
                    ? 'success'
                    : accuracy >= 60
                      ? 'warning'
                      : 'danger';
              return (
                <div className="competency" key={subject.subjectId}>
                  <div className="between wrap">
                    <strong className="row">
                      <span className={resolveSubjectDotClass(subject.code)} />
                      {subject.name}
                    </strong>
                    <span className="row competency-meta">
                      {accuracy === null ? (
                        <span className="badge">Chưa đủ dữ liệu</span>
                      ) : (
                        <>
                          <span className={`badge ${tone}`}>
                            {tone === 'success'
                              ? 'Tốt'
                              : tone === 'warning'
                                ? 'Khá'
                                : 'Cần ưu tiên'}
                          </span>
                          <strong>{formatScore(accuracy)}%</strong>
                        </>
                      )}
                      <Link
                        className="text-link"
                        to={resolveSubjectHref(subject.code)}
                        aria-label={`Ôn ngay ${subject.name}`}
                      >
                        Ôn ngay
                      </Link>
                    </span>
                  </div>
                  {accuracy !== null && (
                    <Progress
                      label={`Năng lực ${subject.name}`}
                      value={accuracy}
                      tone={tone === 'neutral' ? 'primary' : tone}
                    />
                  )}
                  <p className="muted small">
                    Đã trả lời {vietnameseNumber.format(subject.totalAnswered)}{' '}
                    câu · Đúng {vietnameseNumber.format(subject.totalCorrect)} ·
                    Bỏ trống {vietnameseNumber.format(subject.totalBlank)}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        <TodayTasksCard />
      </div>

      <div className="grid-two">
        <section className="card" aria-labelledby="dashboard-strong-heading">
          <h2 id="dashboard-strong-heading">Chuyên đề mạnh</h2>
          {strongTopics.length === 0 ? (
            <p className="muted" style={{ marginTop: '10px' }}>
              Chưa đủ dữ liệu đánh giá chuyên đề mạnh. Hãy luyện thêm tối thiểu
              10 câu khác nhau ở mỗi chuyên đề.
            </p>
          ) : (
            <div className="competency-list">
              {strongTopics.map((topic) => (
                <div className="between wrap" key={topic.topicId}>
                  <div>
                    <strong>{topic.topicName}</strong>
                    <p className="muted small">
                      {topic.attemptsCount} lượt luyện
                    </p>
                  </div>
                  <MasteryBadge masteryScore={topic.masteryScore} />
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card" aria-labelledby="dashboard-weak-heading">
          <h2 id="dashboard-weak-heading">Chuyên đề cần cải thiện</h2>
          {weakTopics.length === 0 ? (
            <p className="muted" style={{ marginTop: '10px' }}>
              Chưa có chuyên đề yếu cần cảnh báo hoặc chưa đủ dữ liệu đánh giá.
            </p>
          ) : (
            <div className="competency-list">
              {weakTopics.map((topic) => (
                <div className="between wrap" key={topic.topicId}>
                  <div>
                    <strong>{topic.topicName}</strong>
                    <p className="muted small">
                      {topic.attemptsCount} lượt luyện
                    </p>
                  </div>
                  <MasteryBadge masteryScore={topic.masteryScore} />
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {chartsSlot}

      <section className="card" aria-labelledby="dashboard-recent-heading">
        <div className="between wrap">
          <h2 id="dashboard-recent-heading">Hoạt động gần đây</h2>
          <Link className="text-link" to="/exam/history">
            Xem tất cả <Icon name="arrowRight" size={15} />
          </Link>
        </div>
        {recentActivity.length === 0 ? (
          <p className="muted" style={{ marginTop: '10px' }}>
            Chưa có hoạt động nào gần đây.
          </p>
        ) : (
          <div className="task-list">
            {recentActivity.slice(0, 5).map((item) => {
              const isFinalized =
                item.status === 'GRADED' || item.status === 'EXPIRED';
              const targetTo = isFinalized
                ? `/exam/${item.attemptId}/review`
                : `/exam/${item.attemptId}`;
              const actionLabel = isFinalized
                ? 'Xem lại'
                : item.status === 'IN_PROGRESS'
                  ? 'Tiếp tục'
                  : 'Xem lượt làm';
              const activityTimestamp = item.submittedAt ?? item.startedAt;
              return (
                <div className="task-row" key={item.attemptId}>
                  <span className={`badge ${statusTones[item.status]}`}>
                    {statusLabels[item.status]}
                  </span>
                  <div>
                    <strong>{item.examTitle ?? modeLabels[item.mode]}</strong>
                    <p className="muted small">
                      {modeLabels[item.mode]} ·{' '}
                      <time dateTime={activityTimestamp}>
                        {formatDateTime(activityTimestamp)}
                      </time>{' '}
                      · <strong>{formatRecentActivityScore(item)}</strong>
                    </p>
                  </div>
                  <Link className="button small" to={targetTo}>
                    {actionLabel}
                  </Link>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

function GuestHomeView() {
  return (
    <div className="page dashboard">
      <PageHeader
        title="Tổng quan học tập"
        description="Đăng nhập để theo dõi Điểm mô phỏng, tiến độ theo từng phần thi và lịch sử luyện tập."
      />
      <section className="hero card" aria-labelledby="guest-hero-heading">
        <span className="badge hero-badge">V-ACT Learning Platform</span>
        <h2 id="guest-hero-heading">Sẵn sàng chinh phục kỳ thi ĐGNL V-ACT</h2>
        <p>
          Luyện tập có hệ thống trên cả 4 phần thi: Tiếng Việt, Tiếng Anh, Toán
          và Tư duy khoa học.
        </p>
        <div className="row wrap hero-actions">
          <Link className="button white" to="/login">
            Đăng nhập <Icon name="arrowRight" size={16} />
          </Link>
          <Link className="button ghost" to="/learn">
            Xem trước chuyên đề
          </Link>
        </div>
      </section>
      <div className="grid-two">
        {subjects.map((subject) => (
          <Link
            className="card between"
            key={subject.id}
            to={`/learn/${subject.id}`}
          >
            <strong className="row">
              <span className={`subject-dot ${subject.id}`} />
              {subject.name}
            </strong>
            <Icon name="arrowRight" size={16} />
          </Link>
        ))}
      </div>
    </div>
  );
}

export function HomePage() {
  const { account } = useOutletContext<AppOutletContext>();
  const query = useQuery({
    ...studentDashboardQueryOptions(account?.userId),
    enabled: Boolean(account?.userId),
  });

  if (account === undefined) {
    return (
      <div className="page dashboard">
        <PageHeader title="Tổng quan học tập" />
        <section className="card" role="status">
          <p className="muted">Đang kiểm tra phiên đăng nhập…</p>
        </section>
      </div>
    );
  }

  if (account === null) {
    return <GuestHomeView />;
  }

  if (query.isPending) {
    return (
      <div className="page dashboard">
        <PageHeader title={`Chào ${account.name || 'bạn'}`} />
        <section className="card" role="status">
          <p className="muted">Đang tải dữ liệu tổng quan học tập…</p>
        </section>
      </div>
    );
  }

  if (query.isError) {
    const kind = dashboardFailureKind(query.error);
    return (
      <div className="page dashboard">
        <PageHeader title={`Chào ${account.name || 'bạn'}`} />
        <section className="card stack" role="alert">
          <p className="muted">
            {kind === 'unauthorized'
              ? 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
              : kind === 'forbidden'
                ? 'Tài khoản của bạn chưa được cấp quyền xem bảng điều khiển học sinh.'
                : 'Không thể tải dữ liệu tổng quan học tập lúc này.'}
          </p>
          <div className="row wrap">
            {kind === 'unauthorized' ? (
              <Link className="button small primary" to="/login">
                Đăng nhập lại
              </Link>
            ) : (
              <button
                type="button"
                className="button small primary"
                onClick={() => {
                  void query.refetch();
                }}
              >
                <Icon name="refresh" size={15} /> Thử lại
              </button>
            )}
          </div>
        </section>
      </div>
    );
  }

  return (
    <StudentDashboardView
      accountName={account.name}
      data={query.data}
      chartsSlot={
        query.data.hasData && account.userId ? (
          <AnalyticsChartsSection
            key={account.userId}
            userId={account.userId}
          />
        ) : undefined
      }
    />
  );
}
