import { useState } from 'react';
import { Icon } from '../../components/icon';
import type { ExamAnswerMap } from './exam-state';
import { countAnsweredQuestions } from './exam-state';
import type { ExamAttemptSnapshot } from './exam-types';

export type PaletteFilter = 'all' | 'unanswered' | 'marked';

export type PaletteCellStatus =
  | 'unanswered'
  | 'answered'
  | 'unanswered-marked'
  | 'answered-marked';

export function getPaletteCellMeta({
  order,
  answered,
  marked,
  isCurrent,
}: {
  order: number;
  answered: boolean;
  marked: boolean;
  isCurrent: boolean;
}): {
  status: PaletteCellStatus;
  className: string;
  ariaLabel: string;
} {
  const status: PaletteCellStatus = answered
    ? marked
      ? 'answered-marked'
      : 'answered'
    : marked
      ? 'unanswered-marked'
      : 'unanswered';

  const className = [
    'number',
    'exam-numeric',
    answered ? 'answered' : 'unanswered',
    marked ? 'marked' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const labelParts = [
    `Câu ${order}`,
    answered ? 'đã làm' : 'chưa làm',
    ...(marked ? ['đã đánh dấu'] : []),
    ...(isCurrent ? ['đang mở'] : []),
  ];

  return {
    status,
    className,
    ariaLabel: labelParts.join(', '),
  };
}

const filterLabels: readonly { id: PaletteFilter; label: string }[] = [
  { id: 'all', label: 'Tất cả' },
  { id: 'unanswered', label: 'Chưa làm' },
  { id: 'marked', label: 'Đánh dấu' },
];

/**
 * 4-section V-ACT question palette (T033.4): distinguishes answered,
 * unanswered, and flagged items using both visual symbols (check, dashed
 * outline, flag icon) and color tokens, plus quick filters to jump to any item.
 */
export function ExamQuestionPalette({
  attempt,
  currentOrder,
  answers,
  markedIds,
  inModal = false,
  initialFilter = 'all',
  onSelectOrder,
  footer,
}: {
  attempt: ExamAttemptSnapshot;
  currentOrder: number;
  answers: ExamAnswerMap;
  markedIds: readonly string[];
  inModal?: boolean;
  initialFilter?: PaletteFilter;
  onSelectOrder: (order: number) => void;
  footer?: React.ReactNode;
}) {
  const [filter, setFilter] = useState<PaletteFilter>(initialFilter);
  const markedSet = new Set(markedIds);
  const totalCount = attempt.questions.length;
  const answeredCount = countAnsweredQuestions(attempt.questions, answers);
  const unansweredCount = totalCount - answeredCount;
  const markedCount = attempt.questions.filter((item) =>
    markedSet.has(item.id),
  ).length;

  const isAnswered = (questionId: string, optionIds: readonly string[]) => {
    const selected = answers[questionId];
    return Boolean(selected && optionIds.includes(selected));
  };

  const matchesFilter = (answered: boolean, marked: boolean) => {
    if (filter === 'unanswered') return !answered;
    if (filter === 'marked') return marked;
    return true;
  };

  const sectionsWithItems = attempt.sections
    .map((section) => {
      const items = attempt.questions
        .filter((question) => question.sectionCode === section.code)
        .map((question) => {
          const answered = isAnswered(
            question.id,
            question.options.map((option) => option.id),
          );
          const marked = markedSet.has(question.id);
          return { question, answered, marked };
        })
        .filter((entry) => matchesFilter(entry.answered, entry.marked));
      return { section, items };
    })
    .filter((group) => group.items.length > 0);

  return (
    <div className="exam-palette-inner">
      <div className="between wrap">
        {!inModal ? (
          <h2>Bảng câu hỏi</h2>
        ) : (
          <span className="muted small">Trạng thái bài làm</span>
        )}
        <div className="row wrap">
          <span className="badge primary exam-numeric">
            {answeredCount}/{totalCount} đã làm
          </span>
          {markedCount > 0 && (
            <span
              className="badge palette-flag-badge exam-numeric"
              data-palette-marked-count={markedCount}
            >
              <Icon name="flag" size={12} />
              {markedCount} cờ
            </span>
          )}
        </div>
      </div>

      <div
        className="exam-palette-legend"
        aria-label="Chú giải ký hiệu bảng câu"
      >
        <span className="exam-legend-item">
          <span className="exam-legend-swatch answered" aria-hidden="true">
            <Icon name="check" size={11} />
          </span>
          Đã làm ({answeredCount})
        </span>
        <span className="exam-legend-item">
          <span className="exam-legend-swatch unanswered" aria-hidden="true" />
          Chưa làm ({unansweredCount})
        </span>
        <span className="exam-legend-item">
          <span className="exam-legend-swatch marked" aria-hidden="true">
            <Icon name="flag" size={11} />
          </span>
          Đánh dấu ({markedCount})
        </span>
      </div>

      <div
        className="row wrap exam-palette-filters"
        role="group"
        aria-label="Lọc câu hỏi trong bảng"
      >
        {filterLabels.map((item) => (
          <button
            key={item.id}
            type="button"
            className="button small"
            aria-pressed={filter === item.id}
            onClick={() => setFilter(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="palette-list">
        {sectionsWithItems.length === 0 ? (
          <p className="muted small" role="status">
            Không có câu hỏi nào thuộc bộ lọc đang chọn.
          </p>
        ) : (
          sectionsWithItems.map(({ section, items }) => (
            <section key={section.code} className="exam-palette-section">
              <h3>{section.name}</h3>
              <div className="number-grid">
                {items.map(({ question, answered, marked }) => {
                  const isCurrent = question.order === currentOrder;
                  const meta = getPaletteCellMeta({
                    order: question.order,
                    answered,
                    marked,
                    isCurrent,
                  });

                  return (
                    <button
                      key={question.id}
                      type="button"
                      className={meta.className}
                      aria-current={isCurrent ? 'step' : undefined}
                      aria-label={meta.ariaLabel}
                      data-question-order={question.order}
                      data-answered={answered ? 'true' : 'false'}
                      data-marked={marked ? 'true' : 'false'}
                      data-palette-status={meta.status}
                      onClick={() => onSelectOrder(question.order)}
                    >
                      <span className="number-value">{question.order}</span>
                      <span className="number-markers" aria-hidden="true">
                        {answered && (
                          <span className="number-check">
                            <Icon name="check" size={10} />
                          </span>
                        )}
                        {marked && (
                          <span className="number-flag">
                            <Icon name="flag" size={10} />
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          ))
        )}
      </div>

      {footer}
    </div>
  );
}
