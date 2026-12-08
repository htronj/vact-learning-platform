import { useState } from 'react';
import { Link, useOutletContext } from 'react-router';
import { Icon } from '../../components/icon';
import type { AppOutletContext } from '../../layouts/app-layout';
import { PreviewExamples } from '../preview/preview-examples';
import {
  formatTime,
  initialSeconds,
  readDemoAttempt,
  totalQuestions,
} from './exam-demo';
import { PageHeader, Progress, subjects, Symbol } from './workspace';

const tasks = [
  {
    title: 'Ôn hình học Oxy — Phương trình đường thẳng',
    duration: 15,
    to: '/learn/math/pt-duong-thang',
  },
  { title: 'Luyện đọc hiểu Tiếng Anh', duration: 20, to: '/learn/en' },
  { title: 'Làm lại 4 câu sai ở Đề thi thử 02', duration: 10, to: '/mistakes' },
];

const examDate = new Date('2027-05-09T00:00:00+07:00');
const vietnameseNumber = new Intl.NumberFormat('vi-VN');

export function HomePage() {
  const { account } = useOutletContext<AppOutletContext>();
  const [completed, setCompleted] = useState([true, false, false]);

  const days = Math.ceil((examDate.getTime() - Date.now()) / 86_400_000);
  const attempt = readDemoAttempt();
  const answered = attempt ? Object.keys(attempt.answers).length : 73;
  const percent = Math.round((answered / totalQuestions) * 100);
  const remaining = attempt
    ? Math.max(0, Math.ceil((attempt.endTime - Date.now()) / 1000))
    : initialSeconds;
  const finished = attempt?.submitted || remaining === 0;
  return (
    <div className="page dashboard">
      <PageHeader
        title={account?.name ? `Chào ${account.name}` : 'Tổng quan học tập'}
        description="Tiếp tục nhịp ôn tập hôm nay để chạm mục tiêu 950+ điểm V-ACT."
      >
        <div className="row wrap">
          <span className="badge energy">
            <Icon name="flame" size={15} />5 ngày liên tiếp
          </span>
          <span className="badge primary">
            <Icon name="calendar" size={15} />
            {days > 0 ? `Còn ${days} ngày · ` : ''}
            <time dateTime="2027-05-09">09/05/2027</time>
          </span>
        </div>
      </PageHeader>
      <div className="dashboard-top">
        <section className="hero card">
          <div className="between wrap">
            <span className="badge hero-badge">
              {finished ? 'Lượt làm đã kết thúc' : 'Đề đang làm dở'}
            </span>
            <span className="badge hero-time">
              <Icon name="timer" size={15} />{' '}
              {finished ? 'Đã kết thúc' : `Còn ${formatTime(remaining)}`}
            </span>
          </div>
          <h2>Đề thi thử V-ACT 03</h2>
          <p>
            Đã trả lời{' '}
            <strong>
              {answered}/{totalQuestions} câu
            </strong>{' '}
            ({percent}%) {attempt && '· Đã lưu trong phiên này'}
          </p>
          <Progress value={percent} label="Tiến độ đề thi minh họa" />
          <div className="row wrap hero-actions">
            <Link className="button white" to="/exam/3">
              {finished ? 'Xem lượt làm' : 'Tiếp tục làm bài'}{' '}
              <Icon name="arrowRight" size={16} />
            </Link>
            <Link className="button ghost" to="/mistakes">
              Xem sổ tay lỗi sai (4)
            </Link>
          </div>
        </section>
        <section className="card score-card">
          <div className="between">
            <h2>Điểm gần nhất</h2>
            <span className="badge success">+35 điểm ↑</span>
          </div>
          <p className="score">
            820 <span>/ 1.200</span>
          </p>
          <p className="muted">Điểm mô phỏng · Đề thi thử 02</p>
          <div className="between muted score-target">
            <span>Tiến độ tới mục tiêu</span>
            <strong>820 / 950 điểm</strong>
          </div>
          <Progress value={86} label="Tiến độ tới mục tiêu" tone="success" />
          <div className="between score-footer">
            <img
              src="/vact-score-trend.svg"
              width="120"
              height="27"
              alt="Điểm tăng qua bốn đề gần nhất"
            />
            <Link className="text-link" to="/exam?tab=history">
              Xem điểm <Icon name="arrowRight" size={15} />
            </Link>
          </div>
        </section>
      </div>
      <div className="grid-two">
        <section className="card">
          <div className="between wrap">
            <h2>Năng lực theo phần</h2>
            <span className="muted small">Cập nhật sau Đề 02</span>
          </div>
          <div className="competency-list">
            {subjects.map((subject) => {
              const tone =
                subject.score >= 80
                  ? 'success'
                  : subject.score >= 60
                    ? 'warning'
                    : 'danger';
              return (
                <div className="competency" key={subject.id}>
                  <div className="between wrap">
                    <strong className="row">
                      <span className={`subject-dot ${subject.id}`} />
                      {subject.name}
                    </strong>
                    <span className="row competency-meta">
                      <span className={`badge ${tone}`}>
                        {tone === 'success'
                          ? 'Tốt'
                          : tone === 'warning'
                            ? 'Khá'
                            : 'Cần ưu tiên'}
                      </span>
                      <strong>{vietnameseNumber.format(subject.score)}%</strong>
                      <Link
                        className="text-link"
                        to={`/learn/${subject.id}`}
                        aria-label={`Ôn ngay ${subject.name}`}
                      >
                        Ôn ngay
                      </Link>
                    </span>
                  </div>
                  <Progress
                    label={`Năng lực ${subject.name}`}
                    value={subject.score}
                    tone={tone}
                  />
                </div>
              );
            })}
          </div>
        </section>
        <section className="card">
          <div className="between wrap">
            <h2>Nhiệm vụ hôm nay</h2>
            <span className="badge primary">
              {completed.filter(Boolean).length}/{tasks.length} đã xong
            </span>
          </div>
          <div className="task-list">
            {tasks.map((task, index) => (
              <div className="task-row" key={task.to}>
                <input
                  type="checkbox"
                  aria-label={`Hoàn thành ${task.title}`}
                  checked={completed[index]}
                  onChange={() =>
                    setCompleted((previous) =>
                      previous.map((value, current) =>
                        current === index ? !value : value,
                      ),
                    )
                  }
                />
                <div>
                  <strong>{task.title}</strong>
                  <p className="muted small">~{task.duration} phút</p>
                </div>
                <Link
                  className={
                    completed[index] ? 'button small' : 'button small soft'
                  }
                  to={task.to}
                >
                  {completed[index] ? 'Xem lại' : 'Bắt đầu'}
                </Link>
              </div>
            ))}
          </div>
        </section>
      </div>
      <div className="grid-three shortcuts">
        <Link className="card" to="/mistakes">
          <Symbol icon="alert" tone="danger" />
          <span>
            <strong>Luyện lại 4 câu sai</strong>
            <small>Ôn các lỗi gần đây</small>
          </span>
          <Icon name="arrowRight" />
        </Link>
        <Link className="card" to="/library?doc=doc-ptdt">
          <Symbol icon="library" />
          <span>
            <strong>Thư viện công thức Oxy</strong>
            <small>Mở nhanh tài liệu tóm tắt</small>
          </span>
          <Icon name="arrowRight" />
        </Link>
        <Link className="card" to="/learn/sci">
          <Symbol icon="book" tone="science" />
          <span>
            <strong>Củng cố Tư duy khoa học</strong>
            <small>Phần thấp nhất · 54%</small>
          </span>
          <Icon name="arrowRight" />
        </Link>
      </div>
      <div className="card preview-data">
        <PreviewExamples />
      </div>
    </div>
  );
}
