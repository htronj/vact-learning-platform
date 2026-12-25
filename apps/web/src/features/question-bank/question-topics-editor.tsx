import {
  questionTopicAssignmentsSchema,
  type QuestionTopicAssignment,
} from '@vact/contracts';
import { useId, useRef } from 'react';

export interface QuestionTopicOption {
  readonly id: string;
  readonly name: string;
}

export interface QuestionTopicDraftRow {
  readonly rowId: string;
  readonly topicId: string;
  readonly weightText: string;
  readonly isPrimary: boolean;
}

export interface QuestionTopicsValidationResult {
  readonly assignments?: QuestionTopicAssignment[];
  readonly totalWeight: number;
  readonly errors: readonly string[];
}

export function parseTopicWeight(rawText: string): number {
  const normalized = rawText.trim().replace(',', '.');
  if (!normalized) return Number.NaN;
  return Number(normalized);
}

export function validateQuestionTopicRows(
  rows: readonly QuestionTopicDraftRow[],
): QuestionTopicsValidationResult {
  const candidate = rows.map((row) => ({
    topicId: row.topicId,
    weight: parseTopicWeight(row.weightText),
    isPrimary: row.isPrimary,
  }));

  const totalWeight = candidate.reduce(
    (sum, item) => (Number.isFinite(item.weight) ? sum + item.weight : sum),
    0,
  );

  const parsed = questionTopicAssignmentsSchema.safeParse(candidate);
  if (parsed.success) {
    return {
      assignments: parsed.data,
      totalWeight,
      errors: [],
    };
  }

  return {
    totalWeight,
    errors: Array.from(
      new Set(parsed.error.issues.map((issue) => issue.message)),
    ),
  };
}

/**
 * Distributes weight 1.0000 evenly across rows (4 decimal precision), putting
 * any rounding remainder on the primary row (or first row if none marked).
 */
export function distributeEqualWeights(
  rows: readonly QuestionTopicDraftRow[],
): QuestionTopicDraftRow[] {
  if (rows.length === 0) return [];
  const baseUnits = Math.floor(10000 / rows.length);
  const remainder = 10000 - baseUnits * rows.length;
  const primaryIndex = Math.max(
    0,
    rows.findIndex((row) => row.isPrimary),
  );

  return rows.map((row, idx) => {
    const units = baseUnits + (idx === primaryIndex ? remainder : 0);
    return {
      ...row,
      weightText: (units / 10000).toString(),
    };
  });
}

export interface QuestionTopicsEditorProps {
  rows: readonly QuestionTopicDraftRow[];
  availableTopics: readonly QuestionTopicOption[];
  readOnly?: boolean;
  onChange: (next: QuestionTopicDraftRow[]) => void;
}

/**
 * Weighted multi-topic selector for question versions (T026.1): allows picking
 * multiple topics, entering numeric weights (supporting comma or dot decimals),
 * selecting exactly one primary topic, and validating live via Zod (T026.2).
 */
export function QuestionTopicsEditor({
  rows,
  availableTopics,
  readOnly = false,
  onChange,
}: QuestionTopicsEditorProps) {
  const legendId = useId();
  const primaryGroupName = useId();
  const nextRowSeqRef = useRef(1);
  const validation = validateQuestionTopicRows(rows);
  const isTotalValid = Math.abs(validation.totalWeight - 1) <= 1e-9;

  const updateRow = (rowId: string, patch: Partial<QuestionTopicDraftRow>) => {
    onChange(
      rows.map((row) => (row.rowId === rowId ? { ...row, ...patch } : row)),
    );
  };

  const setPrimary = (targetRowId: string) => {
    onChange(
      rows.map((row) => ({
        ...row,
        isPrimary: row.rowId === targetRowId,
      })),
    );
  };

  const addTopicRow = () => {
    const usedIds = new Set(rows.map((row) => row.topicId.toLowerCase()));
    const nextTopic = availableTopics.find(
      (topic) => !usedIds.has(topic.id.toLowerCase()),
    );
    const nextRow: QuestionTopicDraftRow = {
      rowId: `topic-row-${nextRowSeqRef.current++}-${nextTopic?.id ?? 'empty'}`,
      topicId: nextTopic?.id ?? '',
      weightText: rows.length === 0 ? '1' : '0',
      isPrimary: rows.length === 0,
    };
    onChange([...rows, nextRow]);
  };

  const removeRow = (rowId: string) => {
    const remaining = rows.filter((row) => row.rowId !== rowId);
    if (remaining.length > 0 && !remaining.some((row) => row.isPrimary)) {
      remaining[0] = { ...remaining[0]!, isPrimary: true };
    }
    onChange(remaining);
  };

  return (
    <fieldset
      className="card stack question-topics-editor"
      disabled={readOnly}
      aria-labelledby={legendId}
    >
      <div className="between wrap">
        <h3 id={legendId} className="question-topics-legend">
          Chuyên đề & trọng số ({rows.length})
        </h3>
        <div className="row wrap">
          <span
            className={
              isTotalValid && validation.errors.length === 0
                ? 'badge success exam-numeric'
                : 'badge warning exam-numeric'
            }
            role="status"
          >
            Tổng trọng số: {Number(validation.totalWeight.toFixed(4))} / 1
          </span>
          {!readOnly && rows.length > 1 && (
            <button
              type="button"
              className="button small"
              onClick={() => onChange(distributeEqualWeights(rows))}
            >
              Chia đều trọng số
            </button>
          )}
          {!readOnly && (
            <button
              type="button"
              className="button small"
              disabled={rows.length >= 10}
              onClick={addTopicRow}
            >
              <span>+ Thêm chuyên đề</span>
            </button>
          )}
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="muted small">
          Chưa gắn chuyên đề nào. Chọn ít nhất một chuyên đề và đặt tổng trọng
          số bằng 1.
        </p>
      ) : (
        <ul className="question-topics-list">
          {rows.map((row, idx) => {
            const selectId = `${primaryGroupName}-topic-${row.rowId}`;
            const weightId = `${primaryGroupName}-weight-${row.rowId}`;
            return (
              <li key={row.rowId} className="question-topics-row">
                <label className="stack question-field" htmlFor={selectId}>
                  <span>Chuyên đề {idx + 1}</span>
                  <select
                    id={selectId}
                    value={row.topicId}
                    onChange={(event) =>
                      updateRow(row.rowId, { topicId: event.target.value })
                    }
                  >
                    <option value="">-- Chọn chuyên đề --</option>
                    {availableTopics.map((topic) => (
                      <option key={topic.id} value={topic.id}>
                        {topic.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="stack question-field" htmlFor={weightId}>
                  <span>Trọng số</span>
                  <input
                    id={weightId}
                    type="text"
                    inputMode="decimal"
                    className="exam-numeric"
                    value={row.weightText}
                    placeholder="0.7"
                    onChange={(event) =>
                      updateRow(row.rowId, { weightText: event.target.value })
                    }
                  />
                </label>

                <label className="question-topics-primary">
                  <input
                    type="radio"
                    name={primaryGroupName}
                    aria-label={`Đặt chuyên đề ${idx + 1} làm chuyên đề chính`}
                    checked={row.isPrimary}
                    onChange={() => setPrimary(row.rowId)}
                  />
                  <span>Chính</span>
                </label>

                {!readOnly && (
                  <button
                    type="button"
                    className="button small"
                    aria-label={`Xóa chuyên đề ${idx + 1}`}
                    onClick={() => removeRow(row.rowId)}
                  >
                    Xóa
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {validation.errors.length > 0 && (
        <div
          className="card question-save-banner is-error stack"
          role="alert"
          aria-label="Lỗi trọng số chuyên đề"
        >
          <ul className="question-group-error-list">
            {validation.errors.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        </div>
      )}
    </fieldset>
  );
}
