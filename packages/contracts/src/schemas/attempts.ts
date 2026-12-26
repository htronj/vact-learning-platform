import { z } from 'zod';

export const attemptModeSchema = z.enum([
  'EXAM',
  'TOPIC_PRACTICE',
  'CUSTOM_PRACTICE',
  'WEAK_TOPIC',
  'MISTAKE_REVIEW',
  'DIAGNOSTIC',
]);
export type AttemptMode = z.infer<typeof attemptModeSchema>;

export const attemptStatusSchema = z.enum([
  'IN_PROGRESS',
  'SUBMITTED',
  'EXPIRED',
  'GRADED',
]);
export type AttemptStatus = z.infer<typeof attemptStatusSchema>;

export const startAttemptHeadersSchema = z.object({
  'idempotency-key': z.string().trim().min(1).max(128).optional(),
});
export type StartAttemptHeaders = z.infer<typeof startAttemptHeadersSchema>;

export const startAttemptBodySchema = z
  .object({
    examId: z.string().uuid(),
    examVersionId: z.string().uuid().optional(),
    mode: attemptModeSchema.optional().default('EXAM'),
  })
  .strict();
export type StartAttemptBody = z.infer<typeof startAttemptBodySchema>;

export const startAttemptResponseSchema = z
  .object({
    attemptId: z.string().uuid(),
    examId: z.string().uuid().nullable(),
    examVersionId: z.string().uuid().nullable(),
    mode: attemptModeSchema,
    status: attemptStatusSchema,
    startedAt: z.string().datetime({ offset: true }),
    expiresAt: z.string().datetime({ offset: true }).nullable(),
    serverNow: z.string().datetime({ offset: true }),
    maxScore: z.number().min(0),
    revision: z.number().int().min(0),
    questionCount: z.number().int().min(0),
    isReplay: z.boolean(),
  })
  .strict();
export type StartAttemptResponse = z.infer<typeof startAttemptResponseSchema>;

export const ATTEMPT_ERRORS = {
  ATTEMPT_FORBIDDEN: {
    status: 403,
    title: 'Bạn không có quyền bắt đầu lượt làm bài này.',
  },
  ATTEMPT_EXAM_NOT_FOUND: {
    status: 404,
    title: 'Không tìm thấy đề thi đã xuất bản.',
  },
  ATTEMPT_IDEMPOTENCY_CONFLICT: {
    status: 409,
    title: 'Idempotency-Key đã được dùng với dữ liệu yêu cầu khác.',
  },
  ATTEMPT_EXAM_NOT_READY: {
    status: 409,
    title: 'Phiên bản đề thi hiện chưa sẵn sàng để bắt đầu làm bài.',
  },
  ATTEMPT_CONFLICT: {
    status: 409,
    title: 'Không thể bắt đầu lượt làm bài do xung đột trạng thái.',
  },
} as const;

export type AttemptErrorCode = keyof typeof ATTEMPT_ERRORS;

const ATTEMPT_RPC_STATE_MESSAGES: Record<string, AttemptErrorCode> = {
  'idempotency key conflict': 'ATTEMPT_IDEMPOTENCY_CONFLICT',
  'exam version has no questions': 'ATTEMPT_EXAM_NOT_READY',
  'exam contains unpublished question version': 'ATTEMPT_EXAM_NOT_READY',
  'exam contains unpublished question group version': 'ATTEMPT_EXAM_NOT_READY',
};

export function resolveAttemptRpcError(error: {
  code?: string;
  message?: string;
}): AttemptErrorCode | 'invalid' | 'unavailable' {
  const code = error.code ?? '';
  const normalized = (error.message ?? '').trim().toLowerCase();

  switch (code) {
    case '42501':
      return 'ATTEMPT_FORBIDDEN';
    case 'P0002':
      return 'ATTEMPT_EXAM_NOT_FOUND';
    case '22023':
    case '22P02':
    case '22003':
    case '23514':
    case '23502':
      return 'invalid';
    case '55000':
      return ATTEMPT_RPC_STATE_MESSAGES[normalized] ?? 'ATTEMPT_CONFLICT';
    default:
      return 'unavailable';
  }
}
