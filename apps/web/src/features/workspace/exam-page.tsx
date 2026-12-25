import { useEffect, useState } from 'react';
import { Link, useOutletContext, useSearchParams } from 'react-router';
import { Icon } from '../../components/icon';
import {
  formatTime,
  initialAnswers,
  initialSeconds,
  readDemoAttempt,
  saveDemoAttempt,
  totalQuestions,
} from './exam-demo';
import { EmptyPage, isDemo, Modal, PageHeader, subjects } from './workspace';

const questionCount = totalQuestions;
const letters = ['A', 'B', 'C', 'D'];
const questions: Record<number, { prompt: string; options: string[] }> = {
  71: {
    prompt: 'Trung bình mỗi tuần nhóm hoàn thành bao nhiêu bài đọc?',
    options: ['15 bài', '16 bài', '17 bài', '18 bài'],
  },
  72: {
    prompt: 'Tuần nào nhóm hoàn thành nhiều bài đọc nhất?',
    options: ['Tuần 1', 'Tuần 2', 'Tuần 3', 'Cả ba tuần bằng nhau'],
  },
  73: {
    prompt: 'Số bài đọc ở tuần 2 tăng bao nhiêu phần trăm so với tuần 1?',
    options: ['25%', '30%', '40%', '50%'],
  },
  74: {
    prompt:
      'Đường thẳng đi qua A(1; 2) và có vectơ pháp tuyến n = (2; −3) có phương trình tổng quát nào?',
    options: [
      '2x − 3y + 4 = 0',
      '2x − 3y − 4 = 0',
      '3x + 2y − 7 = 0',
      '2x + 3y − 8 = 0',
    ],
  },
};

const tabs = [
  { key: 'full', title: 'Đề thi thử' },
  { key: 'section', title: 'Luyện theo phần' },
  { key: 'history', title: 'Lịch sử' },
];

export function ExamHub() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') ?? 'full';
  if (!isDemo)
    return <EmptyPage title="Luyện đề">Chưa có đề được công bố.</EmptyPage>;
  return (
    <div className="page learn-page">
      <header className="learn-topbar">
        <div className="learn-topbar-left">
          <h1>Sảnh luyện đề</h1>
          <div
            className="learn-subject-tabs"
            role="group"
            aria-label="Chế độ luyện đề"
          >
            {tabs.map((item) => (
              <button
                type="button"
                key={item.key}
                aria-pressed={tab === item.key}
                onClick={() =>
                  setParams(item.key === 'full' ? {} : { tab: item.key })
                }
              >
                {item.title}
              </button>
            ))}
          </div>
        </div>
      </header>
      {tab === 'full' && (
        <section className="card hero">
          <span className="badge hero-badge">Đề đang làm dở</span>
          <h2>Đề thi thử V-ACT 03</h2>
          <p>120 câu · 150 phút · 1.200 điểm mô phỏng</p>
          <div className="hero-actions">
            <Link to="/exam/sample" className="button white">
              Mở phòng thi đề mẫu <Icon name="arrowRight" />
            </Link>
          </div>
        </section>
      )}
      {tab === 'section' && (
        <div className="grid-two">
          {subjects.map((subject) => (
            <section className="card" key={subject.id}>
              <h2>{subject.name}</h2>
              <Link className="text-link" to={`/learn/${subject.id}`}>
                Ôn theo chuyên đề <Icon name="arrowRight" />
              </Link>
            </section>
          ))}
        </div>
      )}
      {tab === 'history' && (
        <section className="card between wrap">
          <div>
            <h2>Đề thi thử V-ACT 02</h2>
            <p className="muted">Điểm mô phỏng</p>
          </div>
          <strong className="score">
            820 <span>/ 1.200</span>
          </strong>
        </section>
      )}
    </div>
  );
}

export function ExamPage() {
  return isDemo ? (
    <ExamWorkspace />
  ) : (
    <EmptyPage title="Phòng thi">Chưa có lượt làm bài.</EmptyPage>
  );
}

function ExamWorkspace() {
  const { dark, toggleTheme } = useOutletContext<{
    dark: boolean;
    toggleTheme: () => void;
  }>();
  const [saved] = useState(readDemoAttempt);
  const [current, setCurrent] = useState(saved?.current ?? 73);
  const [answers, setAnswers] = useState<Record<number, number>>(
    () => saved?.answers ?? initialAnswers(),
  );
  const [flags, setFlags] = useState<number[]>(saved?.flags ?? [74, 88]);
  const [rejected, setRejected] = useState<Record<number, number[]>>({});
  const [endTime, setEndTime] = useState(
    () => saved?.endTime ?? Date.now() + initialSeconds * 1000,
  );
  const [clock, setClock] = useState(() => Date.now());
  const [confirm, setConfirm] = useState(false);
  const [submitted, setSubmitted] = useState(saved?.submitted ?? false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [stacked, setStacked] = useState(false);
  const remaining = Math.max(0, Math.ceil((endTime - clock) / 1000));
  const finished = submitted || remaining === 0;
  const section = subjects[Math.floor((current - 1) / 30)];
  const question = questions[current];
  const count = Object.keys(answers).length;
  useEffect(() => {
    if (finished) return;
    const interval = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [finished]);
  useEffect(() => {
    saveDemoAttempt({ current, endTime, submitted, answers, flags });
  }, [current, endTime, submitted, answers, flags]);

  const palette = (
    <>
      <div className="between">
        <h2>Bản đồ câu hỏi</h2>
        <span className="badge primary">{count}/120</span>
      </div>
      <div className="palette-list">
        {subjects.map((subject, sectionIndex) => (
          <section key={subject.id}>
            <h3>{subject.name}</h3>
            <div className="number-grid">
              {Array.from(
                { length: 30 },
                (_, offset) => sectionIndex * 30 + offset + 1,
              ).map((number) => (
                <button
                  key={number}
                  type="button"
                  className={
                    answers[number] !== undefined ? 'number answered' : 'number'
                  }
                  aria-current={number === current ? 'step' : undefined}
                  aria-label={`Câu ${number}${answers[number] !== undefined ? ', đã trả lời' : ', chưa trả lời'}${flags.includes(number) ? ', đã đánh dấu' : ''}`}
                  onClick={() => {
                    setCurrent(number);
                    setPaletteOpen(false);
                  }}
                >
                  {number}
                  {flags.includes(number) && <span className="flag-dot" />}
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
      <button
        type="button"
        className="button primary full-width"
        disabled={finished}
        onClick={() => {
          setPaletteOpen(false);
          setConfirm(true);
        }}
      >
        Nộp bài
      </button>
    </>
  );
  if (finished)
    return (
      <div className="page">
        <PageHeader
          title={remaining === 0 ? 'Đã hết giờ' : 'Đã nộp bài minh họa'}
        />
        <section className="card">
          <p>
            Đã trả lời <strong>{count}/120 câu</strong>. Bản minh họa ghi nhận
            lựa chọn trong lượt này.
          </p>
          <Link className="button primary" to="/exam">
            Về sảnh luyện đề
          </Link>
          <button
            className="button"
            type="button"
            onClick={() => {
              const now = Date.now();
              setCurrent(73);
              setAnswers(initialAnswers());
              setFlags([74, 88]);
              setRejected({});
              setEndTime(now + initialSeconds * 1000);
              setClock(now);
              setSubmitted(false);
            }}
          >
            Làm lại lượt minh họa
          </button>
        </section>
      </div>
    );
  return (
    <div className="exam-page">
      <header className="exam-header between wrap">
        <div className="row wrap">
          <Link to="/exam" className="button small">
            <Icon name="arrowLeft" />
            Thoát
          </Link>
          <div>
            <h1>Đề thi thử V-ACT 03</h1>
            <span className="muted small">Phòng thi minh họa</span>
          </div>
        </div>
        <div className="row wrap">
          <button
            type="button"
            className="icon-button"
            aria-label={dark ? 'Chuyển chế độ sáng' : 'Chuyển chế độ tối'}
            onClick={toggleTheme}
          >
            <Icon name={dark ? 'sun' : 'moon'} />
          </button>
          <span className="badge warning" aria-label="Thời gian còn lại">
            <Icon name="timer" />
            {formatTime(remaining)}
          </span>
          <button
            type="button"
            className="button small palette-toggle"
            onClick={() => setPaletteOpen(true)}
          >
            <Icon name="grid" /> Bảng câu
          </button>
          <button
            type="button"
            className="button small primary"
            onClick={() => setConfirm(true)}
          >
            Nộp bài
          </button>
        </div>
      </header>
      <div className="exam-grid">
        <div className="stack">
          <div className={stacked ? 'question-grid stacked' : 'question-grid'}>
            {current >= 71 && current <= 73 && (
              <section className="card">
                <div className="between wrap">
                  <h2>Dữ kiện chung · Câu 71–73</h2>
                  <button
                    type="button"
                    className="button small split-toggle"
                    aria-pressed={stacked}
                    onClick={() => setStacked(!stacked)}
                  >
                    {stacked ? 'Xem 2 cột' : 'Xem trên/dưới'}
                  </button>
                </div>
                <p>Số bài đọc hoàn thành trong ba tuần ôn thi V-ACT.</p>
                <table>
                  <thead>
                    <tr>
                      <th>Thời gian</th>
                      <th>Số bài đọc</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[12, 18, 21].map((value, index) => (
                      <tr key={value}>
                        <th scope="row">Tuần {index + 1}</th>
                        <td>{value} bài</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}
            <section className="card">
              <div className="between wrap">
                <h2>
                  Câu {current}{' '}
                  <span className="muted small">/ {questionCount}</span>
                </h2>
                <span className="badge primary">{section.name}</span>
              </div>
              {question ? (
                <>
                  <p className="question-text">{question.prompt}</p>
                  <div className="options">
                    {question.options.map((option, index) => (
                      <div className="exam-option" key={option}>
                        <button
                          type="button"
                          className="button"
                          aria-pressed={answers[current] === index}
                          onClick={() =>
                            setAnswers((previous) => ({
                              ...previous,
                              [current]: index,
                            }))
                          }
                        >
                          <strong>{letters[index]}</strong>{' '}
                          <span
                            className={
                              rejected[current]?.includes(index)
                                ? 'eliminated'
                                : ''
                            }
                          >
                            {option}
                          </span>
                        </button>
                        <button
                          type="button"
                          className="icon-button"
                          aria-label={`Loại trừ phương án ${letters[index]}`}
                          aria-pressed={Boolean(
                            rejected[current]?.includes(index),
                          )}
                          onClick={() =>
                            setRejected((previous) => {
                              const existing = previous[current] ?? [];
                              return {
                                ...previous,
                                [current]: existing.includes(index)
                                  ? existing.filter((value) => value !== index)
                                  : [...existing, index],
                              };
                            })
                          }
                        >
                          −
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p className="muted">
                  Chưa có nội dung minh họa cho câu này. Bạn có thể mở câu 71–74
                  để xem bố cục làm bài.
                </p>
              )}
            </section>
          </div>
          <div className="between wrap exam-actions">
            <button
              type="button"
              className="button"
              disabled={current <= 1}
              onClick={() => setCurrent(current - 1)}
            >
              <Icon name="arrowLeft" />
              Câu trước
            </button>
            <button
              type="button"
              className="button"
              aria-pressed={flags.includes(current)}
              onClick={() =>
                setFlags((previous) =>
                  previous.includes(current)
                    ? previous.filter((number) => number !== current)
                    : [...previous, current],
                )
              }
            >
              <Icon name="flag" />
              Đánh dấu
            </button>
            <button
              type="button"
              className="button primary"
              disabled={current >= questionCount}
              onClick={() => setCurrent(current + 1)}
            >
              Câu tiếp <Icon name="arrowRight" />
            </button>
          </div>
        </div>
        <aside className="card exam-palette">{palette}</aside>
      </div>
      {paletteOpen && (
        <Modal title="Chọn câu hỏi" onClose={() => setPaletteOpen(false)}>
          {palette}
        </Modal>
      )}
      {confirm && (
        <Modal title="Xác nhận nộp bài" onClose={() => setConfirm(false)}>
          <p>
            Đã trả lời {count}/120 câu. Còn {questionCount - count} câu chưa trả
            lời.
          </p>
          <div className="row wrap">
            <button
              type="button"
              className="button"
              onClick={() => setConfirm(false)}
            >
              Quay lại làm tiếp
            </button>
            <button
              type="button"
              className="button primary"
              onClick={() => {
                setConfirm(false);
                setSubmitted(true);
              }}
            >
              Xác nhận nộp bài
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
