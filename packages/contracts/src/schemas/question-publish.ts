import { z } from 'zod';
import { questionStatusSchema } from './questions';

export const publishQuestionResponseSchema = z.object({
  questionId: z.string().uuid(),
  questionVersionId: z.string().uuid(),
  versionNo: z.number().int().positive(),
  versionStatus: questionStatusSchema,
  questionStatus: questionStatusSchema,
});
export type PublishQuestionResponse = z.infer<
  typeof publishQuestionResponseSchema
>;

export const questionPublishErrorCodeSchema = z.enum([
  'QUESTION_NOT_FOUND',
  'QUESTION_FORBIDDEN',
  'QUESTION_ARCHIVED',
  'QUESTION_NO_DRAFT_VERSION',
  'QUESTION_CONTENT_EMPTY',
  'QUESTION_OPTIONS_INSUFFICIENT',
  'QUESTION_ANSWER_KEY_MISSING',
  'QUESTION_ANSWER_KEY_INVALID',
  'QUESTION_SCORING_RULE_INVALID',
  'QUESTION_TOPIC_MISSING',
  'QUESTION_PRIMARY_TOPIC_INVALID',
  'QUESTION_TOPIC_WEIGHT_INVALID',
  'QUESTION_TOPIC_SUBJECT_MISMATCH',
  'QUESTION_PUBLISH_CONFLICT',
]);
export type QuestionPublishErrorCode = z.infer<
  typeof questionPublishErrorCodeSchema
>;

export type QuestionPublishErrorStatus = 403 | 404 | 409 | 422;

export const QUESTION_PUBLISH_ERRORS: Record<
  QuestionPublishErrorCode,
  { status: QuestionPublishErrorStatus; title: string }
> = {
  QUESTION_NOT_FOUND: {
    status: 404,
    title: 'Không tìm thấy câu hỏi.',
  },
  QUESTION_FORBIDDEN: {
    status: 403,
    title: 'Bạn không có quyền xuất bản câu hỏi này.',
  },
  QUESTION_ARCHIVED: {
    status: 409,
    title: 'Câu hỏi đã lưu trữ nên không thể xuất bản.',
  },
  QUESTION_NO_DRAFT_VERSION: {
    status: 409,
    title: 'Câu hỏi không có phiên bản nháp để xuất bản.',
  },
  QUESTION_CONTENT_EMPTY: {
    status: 422,
    title: 'Nội dung câu hỏi không được để trống.',
  },
  QUESTION_OPTIONS_INSUFFICIENT: {
    status: 422,
    title: 'Câu hỏi phải có ít nhất 2 phương án trả lời.',
  },
  QUESTION_ANSWER_KEY_MISSING: {
    status: 422,
    title: 'Phiên bản câu hỏi chưa có đáp án đúng.',
  },
  QUESTION_ANSWER_KEY_INVALID: {
    status: 422,
    title: 'Đáp án đúng không hợp lệ hoặc không thuộc phiên bản này.',
  },
  QUESTION_SCORING_RULE_INVALID: {
    status: 422,
    title: 'Phiên bản quy tắc chấm không được hỗ trợ.',
  },
  QUESTION_TOPIC_MISSING: {
    status: 422,
    title: 'Phiên bản câu hỏi phải gắn ít nhất 1 chuyên đề.',
  },
  QUESTION_PRIMARY_TOPIC_INVALID: {
    status: 422,
    title: 'Phiên bản câu hỏi phải có đúng 1 chuyên đề chính.',
  },
  QUESTION_TOPIC_WEIGHT_INVALID: {
    status: 422,
    title: 'Tổng trọng số chuyên đề phải bằng 1.',
  },
  QUESTION_TOPIC_SUBJECT_MISMATCH: {
    status: 422,
    title: 'Chuyên đề được gắn phải thuộc đúng phần thi của câu hỏi.',
  },
  QUESTION_PUBLISH_CONFLICT: {
    status: 409,
    title: 'Không thể xuất bản câu hỏi ở trạng thái hiện tại.',
  },
};

const PUBLISH_ERROR_BY_MESSAGE: Record<string, QuestionPublishErrorCode> = {
  'archived questions cannot be published': 'QUESTION_ARCHIVED',
  'no draft version to publish': 'QUESTION_NO_DRAFT_VERSION',
  'question content is required': 'QUESTION_CONTENT_EMPTY',
  'question must have at least 2 options': 'QUESTION_OPTIONS_INSUFFICIENT',
  'question version is missing answer key': 'QUESTION_ANSWER_KEY_MISSING',
  'question version must have exactly one answer key':
    'QUESTION_ANSWER_KEY_INVALID',
  'answer key option does not belong to this question version':
    'QUESTION_ANSWER_KEY_INVALID',
  'invalid scoring rule version': 'QUESTION_SCORING_RULE_INVALID',
  'question version must have at least one topic': 'QUESTION_TOPIC_MISSING',
  'question version must have exactly one primary topic':
    'QUESTION_PRIMARY_TOPIC_INVALID',
  'question topic weights must sum to 1': 'QUESTION_TOPIC_WEIGHT_INVALID',
  'question topic must belong to question subject':
    'QUESTION_TOPIC_SUBJECT_MISMATCH',
};

/**
 * Maps PostgreSQL RPC error codes and messages from `api.publish_question` to
 * stable business error codes without exposing raw database messages.
 */
export function resolveQuestionPublishError(
  sqlCode: string | undefined,
  message: string | undefined,
): QuestionPublishErrorCode | null {
  switch (sqlCode) {
    case '42501':
      return 'QUESTION_FORBIDDEN';
    case 'P0002':
      return 'QUESTION_NOT_FOUND';
    case '55000': {
      const normalized = message?.trim().toLowerCase() ?? '';
      return PUBLISH_ERROR_BY_MESSAGE[normalized] ?? 'QUESTION_PUBLISH_CONFLICT';
    }
    default:
      return null;
  }
}
