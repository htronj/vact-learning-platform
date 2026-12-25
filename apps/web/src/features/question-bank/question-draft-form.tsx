import type {
  QuestionDifficulty,
  QuestionStatus,
  SaveQuestionDraftBody,
  Subject,
} from '@vact/contracts';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Icon } from '../../components/icon';
import {
  addDraftOption,
  collectValidationSummary,
  hasQuestionDraftErrors,
  MAX_QUESTION_OPTIONS,
  MIN_QUESTION_OPTIONS,
  optionLabelForIndex,
  removeDraftOption,
  toDraftPreviewPayload,
  toSaveQuestionDraftBody,
  updateDraftOptionContent,
  validateQuestionDraft,
  type QuestionDraftErrors,
  type QuestionDraftState,
} from './question-draft-state';
import { QuestionPreview } from './question-preview';
import { difficultyLabels, statusLabels } from './question-preview-types';

export type QuestionDraftFormProps = {
  state: QuestionDraftState;
  subjects: readonly Subject[];
  questionId?: string;
  versionNo?: number;
  status?: QuestionStatus;
  readOnly?: boolean;
  saving?: boolean;
  creatingVersion?: boolean;
  saveError?: string | null;
  saveSuccess?: string | null;
  initialErrors?: QuestionDraftErrors;
  onChange: (next: QuestionDraftState) => void;
  onSubmit: (body: SaveQuestionDraftBody) => void;
  onCreateVersion?: () => void;
  onReset?: () => void;
};

const emptyErrors: QuestionDraftErrors = { options: {} };

/**
 * Authoring form for V-ACT question drafts (T023.4) with dynamic 2-8 options,
 * accessible correct-answer selection, inline validation + focusable error
 * summary, and live exam-faithful LaTeX preview via QuestionPreview (T027.2).
 */
export function QuestionDraftForm({
  state,
  subjects,
  questionId,
  versionNo,
  status = 'draft',
  readOnly = false,
  saving = false,
  creatingVersion = false,
  saveError = null,
  saveSuccess = null,
  initialErrors,
  onChange,
  onSubmit,
  onCreateVersion,
  onReset,
}: QuestionDraftFormProps) {
  const [errors, setErrors] = useState<QuestionDraftErrors>(
    initialErrors ?? emptyErrors,
  );
  const [hasSubmitted, setHasSubmitted] = useState(Boolean(initialErrors));
  const [failedSubmitCount, setFailedSubmitCount] = useState(0);
  const summaryRef = useRef<HTMLDivElement>(null);

  const summaryItems = collectValidationSummary(state, errors);
  const preview = toDraftPreviewPayload(state, subjects, {
    questionId,
    versionNo,
    status,
  });

  // Only move focus to the error summary immediately after an invalid submit,
  // never while the user is actively fixing fields.
  useEffect(() => {
    if (failedSubmitCount > 0) {
      summaryRef.current?.focus();
    }
  }, [failedSubmitCount]);

  const revalidateIfNeeded = (next: QuestionDraftState) => {
    onChange(next);
    if (hasSubmitted) {
      setErrors(validateQuestionDraft(next));
    }
  };

  const triggerValidatedSubmit = () => {
    if (readOnly || saving) return;

    setHasSubmitted(true);
    const nextErrors = validateQuestionDraft(state);
    setErrors(nextErrors);

    if (hasQuestionDraftErrors(nextErrors)) {
      setFailedSubmitCount((count) => count + 1);
      return;
    }

    onSubmit(toSaveQuestionDraftBody(state));
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    triggerValidatedSubmit();
  };

  const handleAddOption = () => {
    if (readOnly || state.options.length >= MAX_QUESTION_OPTIONS) return;
    revalidateIfNeeded(addDraftOption(state));
  };

  const handleRemoveOption = (index: number) => {
    if (readOnly || state.options.length <= MIN_QUESTION_OPTIONS) return;
    revalidateIfNeeded(removeDraftOption(state, index));
  };

  const disabled = readOnly || saving;

  return (
    <div className="question-editor-layout">
      <form
        className="card stack question-draft-form"
        onSubmit={handleSubmit}
        noValidate
        aria-label="Biểu mẫu soạn thảo câu hỏi"
      >
        <div className="between wrap">
          <div className="stack-tight">
            <h2>{questionId ? 'Chỉnh sửa câu hỏi' : 'Tạo câu hỏi nháp mới'}</h2>
            <p className="muted small">
              Hỗ trợ công thức LaTeX nội tuyến <code>$...$</code> và khối{' '}
              <code>$$...$$</code>.
            </p>
          </div>
          <div className="row wrap">
            {versionNo !== undefined && (
              <span className="badge muted exam-numeric">v{versionNo}</span>
            )}
            <span className="badge muted">{statusLabels[status]}</span>
          </div>
        </div>

        <p className="question-points-note small" role="note">
          <Icon name="alert" size={16} />
          <span>
            Điểm số từng câu được gắn khi đưa câu hỏi vào đề thi (
            <code>exam_questions.points</code>, <code>T031</code>): đề thi thử
            mặc định 10 điểm/câu, luyện tập chuyên đề 1 điểm/câu.
          </span>
        </p>

        {readOnly && (
          <div className="question-readonly-banner small" role="status">
            <div className="row">
              <Icon name="alert" size={16} />
              <span>
                Câu hỏi này đang ở trạng thái{' '}
                <strong>{statusLabels[status]}</strong> nên không thể sửa trực
                tiếp. Thay đổi cho câu đã xuất bản sẽ được tạo qua phiên bản
                mới.
              </span>
            </div>
            {status === 'published' && onCreateVersion && (
              <button
                type="button"
                className="button primary small"
                disabled={creatingVersion}
                onClick={onCreateVersion}
              >
                <Icon name="pen" size={15} />
                <span>
                  {creatingVersion
                    ? 'Đang tạo bản nháp mới…'
                    : 'Sửa (Tạo bản nháp phiên bản mới)'}
                </span>
              </button>
            )}
          </div>
        )}

        {summaryItems.length > 0 && (
          <div
            ref={summaryRef}
            className="question-error-summary"
            role="alert"
            tabIndex={-1}
            aria-labelledby="question-error-summary-title"
          >
            <h3 id="question-error-summary-title">
              Cần hoàn thiện {summaryItems.length} thông tin trước khi lưu
            </h3>
            <ul>
              {summaryItems.map((item) => (
                <li key={item.targetId}>
                  <a href={`#${item.targetId}`}>{item.message}</a>
                </li>
              ))}
            </ul>
          </div>
        )}

        {saveError && (
          <div className="question-save-banner is-error" role="alert">
            <div className="row">
              <Icon name="alert" size={18} />
              <span>{saveError}</span>
            </div>
            {!readOnly && (
              <button
                type="button"
                className="button small"
                onClick={triggerValidatedSubmit}
                disabled={saving}
              >
                <Icon name="refresh" size={16} />
                <span>Thử lưu lại</span>
              </button>
            )}
          </div>
        )}

        {saveSuccess && (
          <div className="question-save-banner is-success" role="status">
            <Icon name="check" size={18} />
            <span>{saveSuccess}</span>
          </div>
        )}

        <div className="question-form-grid">
          <div className="question-field">
            <label htmlFor="question-subject">Môn học *</label>
            <select
              id="question-subject"
              value={state.subjectId}
              disabled={disabled}
              aria-invalid={Boolean(errors.subjectId)}
              aria-describedby={
                errors.subjectId ? 'question-subject-error' : undefined
              }
              onChange={(event) =>
                revalidateIfNeeded({ ...state, subjectId: event.target.value })
              }
            >
              <option value="">Chọn môn học…</option>
              {subjects.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
            </select>
            {errors.subjectId && (
              <p
                id="question-subject-error"
                className="question-field-error"
                role="alert"
              >
                {errors.subjectId}
              </p>
            )}
          </div>

          <div className="question-field">
            <label htmlFor="question-difficulty">Độ khó</label>
            <select
              id="question-difficulty"
              value={state.difficulty}
              disabled={disabled}
              onChange={(event) =>
                revalidateIfNeeded({
                  ...state,
                  difficulty: event.target.value as QuestionDifficulty | '',
                })
              }
            >
              <option value="">Chưa phân loại</option>
              <option value="easy">{difficultyLabels.easy}</option>
              <option value="medium">{difficultyLabels.medium}</option>
              <option value="hard">{difficultyLabels.hard}</option>
            </select>
          </div>

          <div className="question-field">
            <label htmlFor="question-estimated-seconds">
              Thời gian dự kiến (giây)
            </label>
            <input
              id="question-estimated-seconds"
              type="number"
              inputMode="numeric"
              min={1}
              max={7200}
              step={1}
              placeholder="Ví dụ: 60"
              value={state.estimatedSecondsText}
              disabled={disabled}
              aria-invalid={Boolean(errors.estimatedSeconds)}
              aria-describedby={
                errors.estimatedSeconds
                  ? 'question-estimated-seconds-error'
                  : 'question-estimated-seconds-hint'
              }
              onChange={(event) =>
                revalidateIfNeeded({
                  ...state,
                  estimatedSecondsText: event.target.value,
                })
              }
            />
            {errors.estimatedSeconds ? (
              <p
                id="question-estimated-seconds-error"
                className="question-field-error"
                role="alert"
              >
                {errors.estimatedSeconds}
              </p>
            ) : (
              <p id="question-estimated-seconds-hint" className="muted small">
                Để trống nếu chưa ước lượng (1–7200 giây).
              </p>
            )}
          </div>
        </div>

        <div className="question-field">
          <label htmlFor="question-content">Nội dung câu hỏi *</label>
          <textarea
            id="question-content"
            rows={4}
            placeholder="Nhập đề bài. Ví dụ: Tính giá trị tích phân $I = \\int_0^1 2x\\,dx$."
            value={state.content}
            disabled={disabled}
            aria-invalid={Boolean(errors.content)}
            aria-describedby={
              errors.content ? 'question-content-error' : undefined
            }
            onChange={(event) =>
              revalidateIfNeeded({ ...state, content: event.target.value })
            }
          />
          {errors.content && (
            <p
              id="question-content-error"
              className="question-field-error"
              role="alert"
            >
              {errors.content}
            </p>
          )}
        </div>

        <fieldset
          id="question-correct-option-group"
          className="question-options-fieldset"
          aria-describedby={
            errors.correctOptionIndex
              ? 'question-correct-option-error'
              : 'question-options-hint'
          }
        >
          <legend>Phương án trả lời & đáp án đúng *</legend>
          <p id="question-options-hint" className="muted small">
            Từ {MIN_QUESTION_OPTIONS} đến {MAX_QUESTION_OPTIONS} phương án. Chọn
            đúng 1 phương án làm đáp án đúng.
          </p>

          {errors.correctOptionIndex && (
            <p
              id="question-correct-option-error"
              className="question-field-error"
              role="alert"
            >
              {errors.correctOptionIndex}
            </p>
          )}

          <div className="question-options-list">
            {state.options.map((option, index) => {
              const label = optionLabelForIndex(index);
              const isCorrect = state.correctOptionIndex === index + 1;
              const optionError = errors.options[option.id];
              const inputId = `question-option-${index}`;
              const radioId = `question-correct-${index}`;
              const errorId = `question-option-error-${index}`;

              return (
                <div
                  key={option.id}
                  className={
                    isCorrect
                      ? 'question-option-editor is-correct'
                      : 'question-option-editor'
                  }
                >
                  <div className="question-option-editor-top">
                    <label htmlFor={radioId} className="question-correct-radio">
                      <input
                        id={radioId}
                        type="radio"
                        name="correctOptionIndex"
                        value={index + 1}
                        checked={isCorrect}
                        disabled={disabled}
                        onChange={() =>
                          revalidateIfNeeded({
                            ...state,
                            correctOptionIndex: index + 1,
                          })
                        }
                      />
                      <span className="exam-option-key">
                        <span className="sr-only">Phương án </span>
                        {label}
                      </span>
                      <span className="question-correct-label">
                        {isCorrect ? (
                          <>
                            <Icon name="check" size={14} />
                            <span>Đáp án đúng</span>
                          </>
                        ) : (
                          <span>Chọn làm đáp án đúng</span>
                        )}
                      </span>
                    </label>

                    <button
                      type="button"
                      className="button small question-remove-option"
                      aria-label={`Xóa phương án ${label}`}
                      disabled={
                        disabled || state.options.length <= MIN_QUESTION_OPTIONS
                      }
                      onClick={() => handleRemoveOption(index)}
                    >
                      <Icon name="x" size={15} />
                      <span>Xóa</span>
                    </button>
                  </div>

                  <div className="question-field">
                    <label htmlFor={inputId} className="sr-only">
                      Nội dung phương án {label}
                    </label>
                    <input
                      id={inputId}
                      type="text"
                      placeholder={`Nhập nội dung phương án ${label}…`}
                      value={option.content}
                      disabled={disabled}
                      aria-invalid={Boolean(optionError)}
                      aria-describedby={optionError ? errorId : undefined}
                      onChange={(event) =>
                        revalidateIfNeeded(
                          updateDraftOptionContent(
                            state,
                            index,
                            event.target.value,
                          ),
                        )
                      }
                    />
                    {optionError && (
                      <p
                        id={errorId}
                        className="question-field-error"
                        role="alert"
                      >
                        {optionError}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            className="button question-add-option"
            disabled={disabled || state.options.length >= MAX_QUESTION_OPTIONS}
            onClick={handleAddOption}
          >
            Thêm phương án ({state.options.length}/{MAX_QUESTION_OPTIONS})
          </button>
        </fieldset>

        <div className="question-field">
          <label htmlFor="question-hint">Gợi ý làm bài (tùy chọn)</label>
          <textarea
            id="question-hint"
            rows={2}
            placeholder="Gợi ý ngắn giúp học sinh hướng giải quyết…"
            value={state.hint}
            disabled={disabled}
            aria-invalid={Boolean(errors.hint)}
            aria-describedby={errors.hint ? 'question-hint-error' : undefined}
            onChange={(event) =>
              revalidateIfNeeded({ ...state, hint: event.target.value })
            }
          />
          {errors.hint && (
            <p
              id="question-hint-error"
              className="question-field-error"
              role="alert"
            >
              {errors.hint}
            </p>
          )}
        </div>

        <div className="question-field">
          <label htmlFor="question-explanation">
            Lời giải chi tiết (tùy chọn)
          </label>
          <textarea
            id="question-explanation"
            rows={3}
            placeholder="Trình bày lời giải từng bước (hỗ trợ LaTeX)…"
            value={state.explanation}
            disabled={disabled}
            aria-invalid={Boolean(errors.explanation)}
            aria-describedby={
              errors.explanation ? 'question-explanation-error' : undefined
            }
            onChange={(event) =>
              revalidateIfNeeded({ ...state, explanation: event.target.value })
            }
          />
          {errors.explanation && (
            <p
              id="question-explanation-error"
              className="question-field-error"
              role="alert"
            >
              {errors.explanation}
            </p>
          )}
        </div>

        <div className="question-form-actions">
          {!readOnly && (
            <button type="submit" className="button primary" disabled={saving}>
              {saving
                ? 'Đang lưu…'
                : questionId
                  ? 'Lưu thay đổi bản nháp'
                  : 'Lưu câu hỏi nháp'}
            </button>
          )}
          {onReset && (
            <button
              type="button"
              className="button"
              disabled={saving || creatingVersion}
              onClick={() => {
                setHasSubmitted(false);
                setErrors(emptyErrors);
                onReset();
              }}
            >
              {questionId ? 'Tạo câu mới' : 'Xóa biểu mẫu'}
            </button>
          )}
        </div>
      </form>

      <aside className="question-editor-preview" aria-label="Xem trước trực tiếp">
        <QuestionPreview
          question={preview.question}
          audience="teacher"
          teacherSolution={preview.solution}
        />
      </aside>
    </div>
  );
}
