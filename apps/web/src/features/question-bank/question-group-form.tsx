import type {
  AuthoringQuestion,
  QuestionStatus,
  SaveQuestionGroupDraftBody,
} from '@vact/contracts';
import { useId, useState, type FormEvent } from 'react';
import { Icon } from '../../components/icon';
import { MathText } from '../../components/math-text';
import { ExamStimulusPanel } from '../assessment/exam-stimulus-panel';
import { QuestionPreviewImage } from './question-preview-image';
import { statusLabels } from './question-preview-types';
import {
  buildPreviewStimulusGroup,
  serializeStimulusContent,
  validateGroupDraft,
  type QuestionGroupDraftState,
  type QuestionGroupValidationErrors,
} from './question-group-stimulus';

export interface QuestionGroupFormProps {
  state: QuestionGroupDraftState;
  questions: readonly AuthoringQuestion[];
  groupId?: string;
  versionNo?: number;
  status: QuestionStatus;
  readOnly?: boolean;
  readOnlyReason?: string;
  saving?: boolean;
  creatingVersion?: boolean;
  saveError?: string | null;
  saveSuccess?: string | null;
  initialErrors?: QuestionGroupValidationErrors;
  onChange: (next: QuestionGroupDraftState) => void;
  onSubmit: (body: SaveQuestionGroupDraftBody) => void;
  onCreateVersion?: () => void;
  onReset: () => void;
}

/**
 * Shared stimulus authoring form (T025.3): lets teachers compose passages
 * (with LaTeX), data tables, and shared figures, select questions belonging to
 * the cluster, and preview the exact ExamStimulusPanel layout learners see.
 */
export function QuestionGroupForm({
  state,
  questions,
  groupId,
  versionNo,
  status,
  readOnly = false,
  readOnlyReason,
  saving = false,
  creatingVersion = false,
  saveError = null,
  saveSuccess = null,
  initialErrors = {},
  onChange,
  onSubmit,
  onCreateVersion,
  onReset,
}: QuestionGroupFormProps) {
  const formHeadingId = useId();
  const titleId = useId();
  const passageId = useId();
  const tableCaptionId = useId();
  const tableRowsId = useId();
  const tableErrorId = useId();
  const figureSrcId = useId();
  const figureSrcErrorId = useId();
  const figureAltId = useId();
  const figureAltErrorId = useId();
  const figureCaptionId = useId();
  const filterId = useId();

  const [errors, setErrors] =
    useState<QuestionGroupValidationErrors>(initialErrors);
  const [stacked, setStacked] = useState(false);
  const [questionFilter, setQuestionFilter] = useState('');

  const updateField = <K extends keyof QuestionGroupDraftState>(
    field: K,
    value: QuestionGroupDraftState[K],
  ) => {
    setErrors((current) => {
      if (Object.keys(current).length === 0) return current;
      const next = { ...current };
      if (field === 'passage' || field === 'tableRowsText' || field === 'figureSrc') {
        delete next.content;
      }
      if (field === 'tableRowsText' || field === 'tableCaption') {
        delete next.table;
      }
      if (field === 'figureSrc') {
        delete next.figureSrc;
      }
      if (field === 'figureAlt') {
        delete next.figureAlt;
      }
      return next;
    });
    onChange({ ...state, [field]: value });
  };

  const toggleQuestion = (questionId: string) => {
    const exists = state.attachedQuestionIds.includes(questionId);
    const nextIds = exists
      ? state.attachedQuestionIds.filter((id) => id !== questionId)
      : [...state.attachedQuestionIds, questionId];
    updateField('attachedQuestionIds', nextIds);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (readOnly || saving) return;

    const nextErrors = validateGroupDraft(state);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const content = serializeStimulusContent(state);
    const cleanTitle = state.title.trim();
    onSubmit({
      content,
      ...(cleanTitle ? { title: cleanTitle } : { title: null }),
    });
  };

  const errorEntries = Object.entries(errors).filter(
    (entry): entry is [keyof QuestionGroupValidationErrors, string] =>
      Boolean(entry[1]),
  );

  const attachedQuestions = questions.filter((item) =>
    state.attachedQuestionIds.includes(item.questionId),
  );
  const filterNeedle = questionFilter.trim().toLowerCase();
  const filteredQuestions = filterNeedle
    ? questions.filter((item) =>
        item.content.toLowerCase().includes(filterNeedle),
      )
    : questions;

  const previewGroup = buildPreviewStimulusGroup(
    state,
    groupId ?? 'preview-group',
    attachedQuestions.length,
  );

  const disabled = readOnly || saving || creatingVersion;

  return (
    <section
      className="question-group-workspace"
      aria-labelledby={formHeadingId}
    >
      <form
        className="card stack question-group-form"
        onSubmit={handleSubmit}
        noValidate
      >
        <div className="between wrap">
          <div className="row wrap">
            <h2 id={formHeadingId}>
              {groupId ? 'Chỉnh sửa nhóm dữ kiện chung' : 'Tạo nhóm dữ kiện chung'}
            </h2>
            {versionNo !== undefined && (
              <span className="badge muted exam-numeric">v{versionNo}</span>
            )}
            <span className="badge muted">{statusLabels[status]}</span>
          </div>
          {readOnly && status === 'published' && onCreateVersion && (
            <button
              type="button"
              className="button primary small"
              disabled={creatingVersion}
              onClick={onCreateVersion}
            >
              {creatingVersion
                ? 'Đang tạo phiên bản…'
                : 'Sửa (Tạo phiên bản nhóm mới)'}
            </button>
          )}
        </div>

        {readOnly && (
          <p className="muted small" role="status">
            {readOnlyReason ??
              `Phiên bản nhóm này ở trạng thái ${statusLabels[status].toLowerCase()} nên chỉ được xem. Các câu hỏi cũ vẫn gắn cố định với phiên bản này.`}
          </p>
        )}

        {saveSuccess && (
          <div className="card question-save-banner is-success" role="status">
            <Icon name="check" size={16} />
            <span>{saveSuccess}</span>
          </div>
        )}

        {saveError && (
          <div className="card question-save-banner is-error" role="alert">
            <Icon name="alert" size={16} />
            <span>{saveError}</span>
          </div>
        )}

        {errorEntries.length > 0 && (
          <div
            className="card question-save-banner is-error stack"
            role="alert"
            aria-label="Lỗi kiểm tra dữ liệu nhóm"
          >
            <strong>Vui lòng kiểm tra lại dữ kiện trước khi lưu:</strong>
            <ul className="question-group-error-list">
              {errorEntries.map(([key, message]) => (
                <li key={key}>{message}</li>
              ))}
            </ul>
          </div>
        )}

        <label className="stack question-field" htmlFor={titleId}>
          <span>Tiêu đề nhóm dữ kiện</span>
          <input
            id={titleId}
            type="text"
            value={state.title}
            disabled={disabled}
            placeholder="Ví dụ: Đọc hiểu văn bản — Biến đổi khí hậu"
            onChange={(event) => updateField('title', event.target.value)}
          />
        </label>

        <label className="stack question-field" htmlFor={passageId}>
          <span>Đoạn văn / đề dẫn chung (hỗ trợ LaTeX $...$)</span>
          <textarea
            id={passageId}
            rows={5}
            value={state.passage}
            disabled={disabled}
            placeholder="Nhập đoạn đọc hiểu, giả thiết bài toán hoặc bối cảnh thí nghiệm..."
            onChange={(event) => updateField('passage', event.target.value)}
          />
        </label>

        <fieldset className="stack question-group-fieldset" disabled={disabled}>
          <legend>Bảng số liệu dùng chung (tùy chọn)</legend>
          <label className="stack question-field" htmlFor={tableCaptionId}>
            <span>Chú thích bảng</span>
            <input
              id={tableCaptionId}
              type="text"
              value={state.tableCaption}
              placeholder="Ví dụ: Sản lượng quý I năm 2026"
              onChange={(event) =>
                updateField('tableCaption', event.target.value)
              }
            />
          </label>
          <label className="stack question-field" htmlFor={tableRowsId}>
            <span>Nội dung bảng (mỗi dòng là 1 hàng, phân tách cột bằng |)</span>
            <textarea
              id={tableRowsId}
              rows={4}
              value={state.tableRowsText}
              aria-invalid={Boolean(errors.table)}
              aria-describedby={errors.table ? tableErrorId : undefined}
              placeholder={'Tháng | Sản lượng | Tăng trưởng\n1 | 120 | 5%\n2 | 150 | 25%'}
              onChange={(event) =>
                updateField('tableRowsText', event.target.value)
              }
            />
          </label>
          {errors.table && (
            <p id={tableErrorId} className="question-field-error">
              {errors.table}
            </p>
          )}
        </fieldset>

        <fieldset className="stack question-group-fieldset" disabled={disabled}>
          <legend>Hình minh họa chung (tùy chọn)</legend>
          <label className="stack question-field" htmlFor={figureSrcId}>
            <span>Đường dẫn hình (https:// hoặc /assets/...)</span>
            <input
              id={figureSrcId}
              type="url"
              value={state.figureSrc}
              aria-invalid={Boolean(errors.figureSrc)}
              aria-describedby={errors.figureSrc ? figureSrcErrorId : undefined}
              placeholder="https://example.edu.vn/diagrams/chart.png"
              onChange={(event) => updateField('figureSrc', event.target.value)}
            />
          </label>
          {errors.figureSrc && (
            <p id={figureSrcErrorId} className="question-field-error">
              {errors.figureSrc}
            </p>
          )}
          <div className="grid-two">
            <label className="stack question-field" htmlFor={figureAltId}>
              <span>Mô tả thay thế (alt text)</span>
              <input
                id={figureAltId}
                type="text"
                value={state.figureAlt}
                aria-invalid={Boolean(errors.figureAlt)}
                aria-describedby={errors.figureAlt ? figureAltErrorId : undefined}
                placeholder="Biểu đồ nhiệt độ theo tháng"
                onChange={(event) =>
                  updateField('figureAlt', event.target.value)
                }
              />
            </label>
            <label className="stack question-field" htmlFor={figureCaptionId}>
              <span>Chú thích hình</span>
              <input
                id={figureCaptionId}
                type="text"
                value={state.figureCaption}
                placeholder="Nguồn: Số liệu minh họa"
                onChange={(event) =>
                  updateField('figureCaption', event.target.value)
                }
              />
            </label>
          </div>
          {errors.figureAlt && (
            <p id={figureAltErrorId} className="question-field-error">
              {errors.figureAlt}
            </p>
          )}
        </fieldset>

        <fieldset className="stack question-group-fieldset" disabled={disabled}>
          <legend>
            Gắn câu hỏi vào nhóm ({state.attachedQuestionIds.length} đã chọn)
          </legend>
          <p className="muted small">
            Danh sách câu hỏi được chọn để xem trước bố cục cụm câu hỏi dùng
            chung dữ kiện. Liên kết lưu DB vào phiên bản câu hỏi sẽ được hoàn
            tất khi mở API gán nhóm câu hỏi.
          </p>
          {questions.length === 0 ? (
            <p className="muted small">
              Chưa có câu hỏi nào trong ngân hàng để gắn vào nhóm.
            </p>
          ) : (
            <>
              <label className="stack question-field" htmlFor={filterId}>
                <span>Tìm nhanh câu hỏi</span>
                <input
                  id={filterId}
                  type="search"
                  value={questionFilter}
                  placeholder="Lọc theo nội dung câu hỏi..."
                  onChange={(event) => setQuestionFilter(event.target.value)}
                />
              </label>
              <ul className="question-group-attach-list">
                {filteredQuestions.map((item) => {
                  const checked = state.attachedQuestionIds.includes(
                    item.questionId,
                  );
                  return (
                    <li key={item.questionId}>
                      <label className="question-group-attach-row">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleQuestion(item.questionId)}
                        />
                        <span className="question-group-attach-text">
                          <span className="badge muted exam-numeric">
                            v{item.versionNo}
                          </span>
                          <span>{item.content}</span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </fieldset>

        <div className="row wrap">
          {!readOnly && (
            <button
              type="submit"
              className="button primary"
              disabled={saving || creatingVersion}
            >
              {saving ? 'Đang lưu…' : groupId ? 'Lưu bản nháp nhóm' : 'Tạo nhóm nháp'}
            </button>
          )}
          <button
            type="button"
            className="button"
            disabled={saving || creatingVersion}
            onClick={() => {
              setErrors({});
              onReset();
            }}
          >
            Tạo nhóm mới
          </button>
        </div>
      </form>

      <div
        className="stack question-group-preview-pane"
        aria-label="Xem trước dữ kiện dùng chung"
      >
        <div
          className={stacked ? 'question-grid stacked' : 'question-grid'}
          data-layout={stacked ? 'stacked' : 'split'}
        >
          <ExamStimulusPanel
            group={previewGroup}
            stacked={stacked}
            onToggleStacked={() => setStacked((value) => !value)}
            renderFigure={(figure) => <QuestionPreviewImage image={figure} />}
          />
          <div className="stack">
            {attachedQuestions.length === 0 ? (
              <div className="card muted small">
                Chọn ít nhất một câu hỏi ở cột bên trái để xem trước cụm câu hỏi
                đi kèm dữ kiện chung này.
              </div>
            ) : (
              attachedQuestions.map((item, idx) => (
                <article
                  key={item.questionId}
                  className="card stack exam-question-card"
                >
                  <div className="between wrap">
                    <h3 className="question-preview-title">Câu {idx + 1}</h3>
                    <span className="badge muted exam-numeric">
                      v{item.versionNo}
                    </span>
                  </div>
                  <div className="question-text">
                    <MathText text={item.content} />
                  </div>
                </article>
              ))
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
