import {
  QUESTION_PUBLISH_ERRORS,
  type QuestionPublishErrorCode,
  type QuestionStatus,
} from '@vact/contracts';
import { useEffect, useRef } from 'react';
import { Icon } from '../../components/icon';
import { isQuestionPublishErrorCode } from './question-api';
import { statusLabels } from './question-preview-types';

export type PublishConditionId =
  | 'status'
  | 'content'
  | 'options'
  | 'answer-key'
  | 'topics'
  | 'scoring-rule';

export type PublishConditionState = 'ready' | 'missing' | 'pending';

export type PublishChecklistItem = {
  id: PublishConditionId;
  label: string;
  state: PublishConditionState;
  detail: string;
};

export type QuestionPublishPanelProps = {
  questionId: string;
  versionNo: number;
  status: QuestionStatus;
  content: string;
  optionCount: number;
  hasValidAnswerKey: boolean;
  hasUnsavedChanges?: boolean;
  publishing?: boolean;
  disabled?: boolean;
  disabledReason?: string;
  publishError?: { code?: string; message: string } | null;
  publishSuccess?: string | null;
  onPublish: () => void;
};

const STATE_LABELS: Record<PublishConditionState, string> = {
  ready: 'Đạt',
  missing: 'Chưa đạt',
  pending: 'Kiểm tra khi xuất bản',
};

const STATUS_ERROR_CODES = new Set<QuestionPublishErrorCode>([
  'QUESTION_ARCHIVED',
  'QUESTION_NO_DRAFT_VERSION',
  'QUESTION_PUBLISH_CONFLICT',
]);

const ANSWER_ERROR_CODES = new Set<QuestionPublishErrorCode>([
  'QUESTION_ANSWER_KEY_MISSING',
  'QUESTION_ANSWER_KEY_INVALID',
]);

const TOPIC_ERROR_CODES = new Set<QuestionPublishErrorCode>([
  'QUESTION_TOPIC_MISSING',
  'QUESTION_PRIMARY_TOPIC_INVALID',
  'QUESTION_TOPIC_WEIGHT_INVALID',
  'QUESTION_TOPIC_SUBJECT_MISMATCH',
]);

export function buildPublishChecklist(props: {
  status: QuestionStatus;
  content: string;
  optionCount: number;
  hasValidAnswerKey: boolean;
  errorCode?: string;
}): PublishChecklistItem[] {
  const code = isQuestionPublishErrorCode(props.errorCode)
    ? props.errorCode
    : undefined;
  const hasContent = props.content.trim().length > 0;
  const hasEnoughOptions = props.optionCount >= 2;
  const isDraft = props.status === 'draft';
  const isPublished = props.status === 'published';

  const statusItem: PublishChecklistItem =
    code && STATUS_ERROR_CODES.has(code)
      ? {
          id: 'status',
          label: 'Trạng thái phiên bản',
          state: 'missing',
          detail: QUESTION_PUBLISH_ERRORS[code].title,
        }
      : {
          id: 'status',
          label: 'Trạng thái phiên bản',
          state: isDraft || isPublished ? 'ready' : 'missing',
          detail: isDraft
            ? 'Đang ở bản nháp, sẵn sàng xuất bản.'
            : isPublished
              ? 'Phiên bản này đã xuất bản và bất biến.'
              : 'Câu hỏi đã lưu trữ nên không thể xuất bản.',
        };

  const contentItem: PublishChecklistItem =
    code === 'QUESTION_CONTENT_EMPTY'
      ? {
          id: 'content',
          label: 'Nội dung câu hỏi',
          state: 'missing',
          detail: QUESTION_PUBLISH_ERRORS.QUESTION_CONTENT_EMPTY.title,
        }
      : {
          id: 'content',
          label: 'Nội dung câu hỏi',
          state: hasContent ? 'ready' : 'missing',
          detail: hasContent
            ? 'Đã có nội dung câu hỏi.'
            : 'Nội dung câu hỏi đang trống.',
        };

  const optionsItem: PublishChecklistItem =
    code === 'QUESTION_OPTIONS_INSUFFICIENT'
      ? {
          id: 'options',
          label: 'Phương án trả lời',
          state: 'missing',
          detail: QUESTION_PUBLISH_ERRORS.QUESTION_OPTIONS_INSUFFICIENT.title,
        }
      : {
          id: 'options',
          label: 'Phương án trả lời',
          state: hasEnoughOptions ? 'ready' : 'missing',
          detail: hasEnoughOptions
            ? `Có ${props.optionCount} phương án hợp lệ.`
            : `Cần ít nhất 2 phương án trả lời (hiện có ${props.optionCount}).`,
        };

  const answerKeyItem: PublishChecklistItem =
    code && ANSWER_ERROR_CODES.has(code)
      ? {
          id: 'answer-key',
          label: 'Đáp án đúng',
          state: 'missing',
          detail: QUESTION_PUBLISH_ERRORS[code].title,
        }
      : {
          id: 'answer-key',
          label: 'Đáp án đúng',
          state: props.hasValidAnswerKey ? 'ready' : 'missing',
          detail: props.hasValidAnswerKey
            ? 'Đã chọn 1 đáp án đúng thuộc phiên bản này.'
            : 'Chưa có đáp án đúng hợp lệ cho phiên bản này.',
        };

  const topicsItem: PublishChecklistItem =
    code && TOPIC_ERROR_CODES.has(code)
      ? {
          id: 'topics',
          label: 'Chuyên đề & trọng số',
          state: 'missing',
          detail: QUESTION_PUBLISH_ERRORS[code].title,
        }
      : {
          id: 'topics',
          label: 'Chuyên đề & trọng số',
          state: isPublished ? 'ready' : 'pending',
          detail: isPublished
            ? 'Đã đạt yêu cầu chuyên đề chính và tổng trọng số bằng 1.'
            : 'Máy chủ kiểm tra khi xuất bản: cần ít nhất 1 chuyên đề cùng phần thi, đúng 1 chuyên đề chính, tổng trọng số bằng 1.',
        };

  const scoringRuleItem: PublishChecklistItem =
    code === 'QUESTION_SCORING_RULE_INVALID'
      ? {
          id: 'scoring-rule',
          label: 'Quy tắc chấm',
          state: 'missing',
          detail: QUESTION_PUBLISH_ERRORS.QUESTION_SCORING_RULE_INVALID.title,
        }
      : {
          id: 'scoring-rule',
          label: 'Quy tắc chấm',
          state: isPublished ? 'ready' : 'pending',
          detail: isPublished
            ? 'Đã xác nhận quy tắc chấm v1.'
            : 'Máy chủ xác nhận quy tắc chấm v1 khi xuất bản.',
        };

  return [
    statusItem,
    contentItem,
    optionsItem,
    answerKeyItem,
    topicsItem,
    scoringRuleItem,
  ];
}

/**
 * Displays publish readiness checks, triggers atomic publish via the API, and
 * surfaces each server-side business error in Vietnamese (T029.4).
 */
export function QuestionPublishPanel({
  questionId,
  versionNo,
  status,
  content,
  optionCount,
  hasValidAnswerKey,
  hasUnsavedChanges = false,
  publishing = false,
  disabled = false,
  disabledReason,
  publishError = null,
  publishSuccess = null,
  onPublish,
}: QuestionPublishPanelProps) {
  const errorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (publishError) {
      errorRef.current?.focus();
    }
  }, [publishError]);

  const checklist = buildPublishChecklist({
    status,
    content,
    optionCount,
    hasValidAnswerKey,
    errorCode: publishError?.code,
  });
  const canPublish =
    Boolean(questionId) && status === 'draft' && !disabled && !publishing;
  const actionLabel = publishing
    ? 'Đang xuất bản…'
    : status === 'published'
      ? 'Đã xuất bản'
      : status === 'archived'
        ? 'Không thể xuất bản'
        : 'Xuất bản';

  return (
    <section
      className="card stack question-publish-panel"
      aria-label="Xuất bản câu hỏi"
    >
      <div className="between wrap">
        <div className="row wrap">
          <h2>Xuất bản phiên bản v{versionNo}</h2>
          <span
            className={
              status === 'published' ? 'badge success' : 'badge muted'
            }
          >
            {statusLabels[status]}
          </span>
        </div>
        <button
          type="button"
          className="button primary"
          disabled={!canPublish}
          aria-busy={publishing ? 'true' : undefined}
          onClick={onPublish}
        >
          <Icon name={status === 'published' ? 'check' : 'shield'} size={16} />
          <span>{actionLabel}</span>
        </button>
      </div>

      <p className="muted small">
        Khi bấm Xuất bản, máy chủ sẽ kiểm tra bản nháp đã lưu gần nhất (nội
        dung, phương án, đáp án đúng, tổng trọng số chuyên đề bằng 1, đúng 1
        chuyên đề chính và quy tắc chấm v1).
      </p>

      {disabled && !publishing && status === 'draft' && disabledReason && (
        <p className="muted small" role="status">
          {disabledReason}
        </p>
      )}

      {hasUnsavedChanges && status === 'draft' && (
        <div className="question-publish-unsaved-note" role="note">
          <Icon name="alert" size={16} />
          <span>
            Biểu mẫu đang có thay đổi chưa lưu. Hãy bấm Lưu thay đổi bản nháp
            trước khi xuất bản để áp dụng nội dung mới nhất.
          </span>
        </div>
      )}

      {publishSuccess && (
        <div className="question-save-banner is-success" role="status">
          <div className="row">
            <Icon name="check" size={16} />
            <span>{publishSuccess}</span>
          </div>
        </div>
      )}

      {publishError && (
        <div
          ref={errorRef}
          className="question-save-banner is-error"
          role="alert"
          tabIndex={-1}
        >
          <div className="row wrap">
            <Icon name="alert" size={16} />
            <span>{publishError.message}</span>
            {publishError.code && (
              <span className="badge muted exam-numeric">
                {publishError.code}
              </span>
            )}
          </div>
        </div>
      )}

      <ul className="question-publish-checklist" aria-label="Điều kiện xuất bản">
        {checklist.map((item) => {
          const iconName =
            item.state === 'ready'
              ? 'check'
              : item.state === 'missing'
                ? 'alert'
                : 'helpCircle';
          return (
            <li
              key={item.id}
              className={`question-publish-check is-${item.state}`}
            >
              <Icon name={iconName} size={16} />
              <div className="question-publish-check-body">
                <div className="row wrap">
                  <strong>{item.label}</strong>
                  <span
                    className={`question-publish-state-tag is-${item.state}`}
                  >
                    {STATE_LABELS[item.state]}
                  </span>
                </div>
                <p className="small muted">{item.detail}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
