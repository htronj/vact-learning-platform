import { useState, type FormEvent } from 'react';
import { EmptyPage, isDemo, PageHeader, Progress } from './workspace';

const classes = [
  { id: 'A01', name: 'V-ACT A01', students: 50, score: 782, completion: 86 },
  { id: 'A02', name: 'V-ACT A02', students: 44, score: 745, completion: 79 },
];
const tabs = ['Tổng quan lớp', 'Giao bài', 'Soạn câu hỏi'] as const;
const options = ['A', 'B', 'C', 'D'];

type Draft = {
  topic: string;
  question: string;
  choices: string[];
  correct: string;
  explanation: string;
};

export function TeacherPage() {
  const [classId, setClassId] = useState(classes[0].id);
  const classroom = classes.find((item) => item.id === classId) ?? classes[0];
  const [tab, setTab] = useState<(typeof tabs)[number]>(tabs[0]);
  const [assignments, setAssignments] = useState<
    { classId: string; title: string; deadline: string; note?: string }[]
  >([
    {
      classId: 'A01',
      title: 'Đề thi thử V-ACT 02',
      deadline: '2026-12-15T21:00',
    },
  ]);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [notice, setNotice] = useState('');
  const [assignmentTitle, setAssignmentTitle] = useState('');
  if (!isDemo)
    return (
      <EmptyPage title="Khu vực giáo viên">
        Chưa có lớp được hiển thị.
      </EmptyPage>
    );

  function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setAssignments((current) => [
      ...current,
      {
        classId,
        title: assignmentTitle.trim(),
        deadline: String(form.get('deadline')),
        note: String(form.get('note')).trim(),
      },
    ]);
    setAssignmentTitle('');
    event.currentTarget.reset();
    setNotice('Đã thêm bài giao minh họa.');
  }

  function saveDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const field = (name: string) => String(form.get(name) ?? '').trim();
    const draft = {
      topic: field('topic'),
      question: field('question'),
      choices: options.map(field),
      correct: field('correct'),
      explanation: field('explanation'),
    };
    setDrafts((current) => [...current, draft]);
    event.currentTarget.reset();
    setNotice('Đã lưu bản nháp minh họa.');
  }

  function switchTab(value: (typeof tabs)[number]) {
    setNotice('');
    setTab(value);
  }

  return (
    <div className="page">
      <PageHeader
        title="Khu vực giáo viên"
        description="Theo dõi tiến độ lớp, giao bài và soạn câu hỏi."
      />
      <div className="workspace-grid">
        <aside className="card topic-outline">
          <h2>Lớp của tôi</h2>
          <div className="outline-links">
            {classes.map((item) => (
              <button
                type="button"
                className="button"
                key={item.id}
                aria-pressed={classId === item.id}
                onClick={() => {
                  setClassId(item.id);
                  setNotice('');
                }}
              >
                {item.name} · {item.students} học sinh
              </button>
            ))}
          </div>
        </aside>
        <div className="stack">
          <section className="card">
            <h2>{classroom.name}</h2>
            <div className="tabs">
              {tabs.map((item) => (
                <button
                  type="button"
                  aria-pressed={item === tab}
                  key={item}
                  onClick={() => switchTab(item)}
                >
                  {item}
                </button>
              ))}
            </div>
            {tab === 'Tổng quan lớp' && (
              <div className="stack">
                <div className="grid-three">
                  <div className="stat">
                    <small>Học sinh</small>
                    <strong>{classroom.students}</strong>
                  </div>
                  <div className="stat">
                    <small>Điểm trung bình</small>
                    <strong>{classroom.score}</strong>
                  </div>
                  <div className="stat">
                    <small>Tỷ lệ hoàn thành</small>
                    <strong>{classroom.completion}%</strong>
                  </div>
                </div>
                <Progress
                  value={classroom.completion}
                  label="Tỷ lệ hoàn thành"
                />
                <div className="between wrap">
                  <div>
                    <strong>Chuyên đề cần ưu tiên</strong>
                    <p className="muted">
                      Phân tích số liệu · Phương trình đường thẳng
                    </p>
                  </div>
                  <button
                    type="button"
                    className="button soft"
                    onClick={() => {
                      setAssignmentTitle('Bài luyện Phân tích số liệu');
                      switchTab('Giao bài');
                    }}
                  >
                    Giao bài ôn
                  </button>
                </div>
              </div>
            )}
            {tab === 'Giao bài' && (
              <form onSubmit={assign} className="form-grid">
                <label>
                  Tên bài
                  <input
                    required
                    name="title"
                    value={assignmentTitle}
                    onChange={(event) => setAssignmentTitle(event.target.value)}
                  />
                </label>
                <label>
                  Hạn nộp
                  <input required type="datetime-local" name="deadline" />
                </label>
                <label>
                  Ghi chú
                  <textarea name="note" />
                </label>
                <button type="submit" className="button primary">
                  Xác nhận giao bài
                </button>
              </form>
            )}
            {tab === 'Soạn câu hỏi' && (
              <form onSubmit={saveDraft} className="form-grid">
                <label>
                  Chuyên đề
                  <input name="topic" required />
                </label>
                <label>
                  Câu hỏi
                  <textarea name="question" required />
                </label>
                <div className="grid-two">
                  {options.map((option) => (
                    <label key={option}>
                      Phương án {option}
                      <input name={option} required />
                    </label>
                  ))}
                </div>
                <label>
                  Đáp án đúng
                  <select name="correct">
                    {options.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Lời giải
                  <textarea name="explanation" required />
                </label>
                <button type="submit" className="button primary">
                  Lưu bản nháp
                </button>
              </form>
            )}
            {notice && (
              <p className="feedback success" role="status">
                {notice}
              </p>
            )}
          </section>
          {tab === 'Giao bài' && (
            <section className="card">
              <h2>Bài đã giao</h2>
              {assignments
                .filter((item) => item.classId === classId)
                .map((item, index) => (
                  <p key={index}>
                    <strong>{item.title}</strong> ·{' '}
                    <time dateTime={item.deadline}>
                      {item.deadline.replace('T', ' · ')}
                    </time>
                    {item.note && (
                      <small>
                        {' · '}
                        {item.note}
                      </small>
                    )}
                  </p>
                ))}
            </section>
          )}
          {tab === 'Soạn câu hỏi' && (
            <section className="card">
              <h2>Bản nháp câu hỏi</h2>
              {drafts.length ? (
                <ul>
                  {drafts.map((draft, index) => (
                    <li key={index}>
                      <details>
                        <summary>{draft.question}</summary>
                        <p className="muted">{draft.topic}</p>
                        <ul>
                          {draft.choices.map((choice, optionIndex) => (
                            <li key={optionIndex}>
                              {options[optionIndex]}. {choice}
                            </li>
                          ))}
                        </ul>
                        <p>
                          <strong>Đáp án {draft.correct}.</strong>{' '}
                          {draft.explanation}
                        </p>
                      </details>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">Chưa có bản nháp.</p>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
