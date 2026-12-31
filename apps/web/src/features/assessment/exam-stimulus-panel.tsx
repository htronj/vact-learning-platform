import { useId, type ReactNode } from 'react';
import { MathText } from '../../components/math-text';
import type { ExamStimulusFigure, ExamStimulusGroup } from './exam-types';

/**
 * Shared stimulus card for grouped V-ACT questions (T033.2): renders passages
 * with LaTeX formulas, horizontally scrollable data tables, and shared figures
 * with readable mobile ergonomics.
 */
export function ExamStimulusPanel({
  group,
  stacked,
  onToggleStacked,
  renderFigure,
}: {
  group: ExamStimulusGroup;
  stacked: boolean;
  onToggleStacked?: () => void;
  renderFigure?: (figure: ExamStimulusFigure) => ReactNode;
}) {
  const headingId = useId();
  return (
    <section className="card exam-stimulus-card" aria-labelledby={headingId}>
      <div className="between wrap">
        <div>
          <h2 id={headingId}>{group.title}</h2>
          <p className="muted small exam-numeric">
            Dùng chung cho {group.questionOrders.length} câu hỏi
          </p>
        </div>
        {onToggleStacked && (
          <button
            type="button"
            className="button small split-toggle"
            aria-pressed={stacked}
            onClick={onToggleStacked}
          >
            {stacked ? 'Xem 2 cột' : 'Xem trên/dưới'}
          </button>
        )}
      </div>

      {group.passage && (
        <div className="exam-passage">
          <MathText text={group.passage} />
        </div>
      )}

      {group.table && (
        <div
          className="exam-table-scroll"
          role="region"
          tabIndex={0}
          aria-label={group.table.caption ?? 'Bảng số liệu dữ kiện'}
        >
          <table className="exam-data-table exam-numeric">
            {group.table.caption && <caption>{group.table.caption}</caption>}
            <thead>
              <tr>
                {group.table.headers.map((header, headerIndex) => (
                  <th key={`${header}-${headerIndex}`} scope="col">
                    <MathText text={header} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {group.table.rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((cell, cellIndex) =>
                    cellIndex === 0 ? (
                      <th key={cellIndex} scope="row">
                        <MathText text={cell} />
                      </th>
                    ) : (
                      <td key={cellIndex}>
                        <MathText text={cell} />
                      </td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {group.figure &&
        (renderFigure ? (
          renderFigure(group.figure)
        ) : (
          <figure className="exam-figure">
            <img
              src={group.figure.src}
              alt={group.figure.alt}
              loading="lazy"
              decoding="async"
            />
            {group.figure.caption && (
              <figcaption className="muted small">
                <MathText text={group.figure.caption} />
              </figcaption>
            )}
          </figure>
        ))}
    </section>
  );
}
