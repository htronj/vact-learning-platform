import { useState } from 'react';
import { mistakes } from './prototype-data';
import { EmptyPage, isDemo, Modal, PageHeader, Symbol } from './workspace';

export function MistakesPage() {
  const [subject, setSubject] = useState('');
  const [review, setReview] = useState<(typeof mistakes)[number]>();
  const [choice, setChoice] = useState<number>();
  const entries = mistakes.filter(
    (item) => !subject || item.subject === subject,
  );
  if (!isDemo)
    return (
      <EmptyPage title="Sổ tay lỗi sai">Chưa có dữ liệu ôn tập.</EmptyPage>
    );
  return (
    <div className="page stack">
      <PageHeader
        title="Sổ tay lỗi sai"
        description="Ôn lại những câu bạn chưa làm đúng."
      />
      <div className="card row wrap">
        <span className="badge primary">{entries.length} câu cần ôn</span>
        <select
          value={subject}
          aria-label="Lọc lỗi sai theo phần"
          onChange={(event) => setSubject(event.target.value)}
        >
          <option value="">Tất cả phần thi</option>
          {[...new Set(mistakes.map((item) => item.subject))].map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
      </div>
      {entries.map((item) => (
        <article className="card mistake" key={item.id}>
          <Symbol icon="alert" tone="danger" />
          <div>
            <h2>{item.topic}</h2>
            <p className="muted small">
              {item.subject} · {item.source} · Sai {item.timesWrong} lần
            </p>
            <p>{item.excerpt}</p>
          </div>
          <button
            type="button"
            className="button soft"
            onClick={() => {
              setChoice(undefined);
              setReview(item);
            }}
          >
            Luyện lại
          </button>
        </article>
      ))}
      {review && (
        <Modal title={review.topic} onClose={() => setReview(undefined)}>
          <p>{review.excerpt}</p>
          <div className="options">
            {review.options.map((option, index) => (
              <button
                className="button"
                aria-pressed={choice === index}
                type="button"
                key={option}
                onClick={() => setChoice(index)}
              >
                {option}
              </button>
            ))}
          </div>
          {choice !== undefined && (
            <p
              className={
                choice === review.correct
                  ? 'feedback success'
                  : 'feedback warning'
              }
              role="status"
            >
              <strong>
                {choice === review.correct ? 'Chính xác. ' : 'Chưa chính xác. '}
              </strong>
              {review.explanation}
            </p>
          )}
        </Modal>
      )}
    </div>
  );
}
