import { z } from 'zod';

export const attemptIdParamsSchema = z.object({
  attemptId: z.string().uuid(),
});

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

export const attemptTimingSchema = z
  .object({
    startedAt: z.string().datetime({ offset: true }),
    expiresAt: z.string().datetime({ offset: true }).nullable(),
    serverNow: z.string().datetime({ offset: true }),
  })
  .strict();
export type AttemptTiming = z.infer<typeof attemptTimingSchema>;

export const startAttemptResponseSchema = z
  .object({
    attemptId: z.string().uuid(),
    examId: z.string().uuid().nullable(),
    examVersionId: z.string().uuid().nullable(),
    mode: attemptModeSchema,
    status: attemptStatusSchema,
    ...attemptTimingSchema.shape,
    maxScore: z.number().min(0),
    revision: z.number().int().min(0),
    questionCount: z.number().int().min(0),
    isReplay: z.boolean(),
  })
  .strict();
export type StartAttemptResponse = z.infer<typeof startAttemptResponseSchema>;

export const studentAttemptOptionSchema = z
  .object({
    id: z.string().uuid(),
    content: z.string(),
  })
  .strict();
export type StudentAttemptOption = z.infer<typeof studentAttemptOptionSchema>;

export const studentAttemptQuestionSchema = z
  .object({
    attemptQuestionId: z.string().uuid(),
    sortOrder: z.number().int().positive(),
    points: z.number().positive(),
    subjectCode: z.string().min(1),
    subjectName: z.string().min(1),
    content: z.string(),
    difficulty: z.string().nullable(),
    estimatedSeconds: z.number().int().positive().nullable(),
    groupVersionId: z.string().uuid().nullable(),
    groupTitle: z.string().nullable(),
    groupContent: z.string().nullable(),
    options: z.array(studentAttemptOptionSchema),
    selectedOptionId: z.string().uuid().nullable(),
    isMarked: z.boolean(),
    timeSpentSeconds: z.number().int().min(0),
    answeredAt: z.string().datetime({ offset: true }).nullable(),
  })
  .strict();
export type StudentAttemptQuestion = z.infer<
  typeof studentAttemptQuestionSchema
>;

export const studentAttemptPayloadSchema = z
  .object({
    attemptId: z.string().uuid(),
    examId: z.string().uuid().nullable(),
    examTitle: z.string().nullable(),
    examVersionId: z.string().uuid().nullable(),
    mode: attemptModeSchema,
    status: attemptStatusSchema,
    ...attemptTimingSchema.shape,
    maxScore: z.number().min(0),
    revision: z.number().int().min(0),
    questionCount: z.number().int().min(0),
    questions: z.array(studentAttemptQuestionSchema),
  })
  .strict();
export type StudentAttemptPayload = z.infer<typeof studentAttemptPayloadSchema>;

export const saveAttemptAnswerItemSchema = z
  .object({
    attemptQuestionId: z.string().uuid(),
    selectedOptionId: z.string().uuid().nullable(),
    isMarked: z.boolean(),
    timeSpentSeconds: z.number().int().safe().min(0).max(86400).optional(),
  })
  .strict();
export type SaveAttemptAnswerItem = z.infer<typeof saveAttemptAnswerItemSchema>;

export const saveAttemptAnswersBodySchema = z
  .object({
    expectedRevision: z.number().int().safe().min(0).max(2_147_483_647),
    mutationId: z.string().trim().min(1).max(128),
    items: z.array(saveAttemptAnswerItemSchema).min(1).max(120),
  })
  .strict()
  .superRefine((body, ctx) => {
    const seen = new Set<string>();
    for (const [i, item] of body.items.entries()) {
      const id = item.attemptQuestionId.toLowerCase();
      if (seen.has(id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['items', i, 'attemptQuestionId'],
          message: 'Duplicate attemptQuestionId in batch',
        });
        return;
      }
      seen.add(id);
    }
  });
export type SaveAttemptAnswersBody = z.infer<
  typeof saveAttemptAnswersBodySchema
>;

export const saveAttemptAnswersResponseSchema = z
  .object({
    attemptId: z.string().uuid(),
    status: attemptStatusSchema,
    revision: z.number().int().min(0),
    serverNow: z.string().datetime({ offset: true }),
    savedCount: z.number().int().min(0),
    isReplay: z.boolean(),
  })
  .strict();
export type SaveAttemptAnswersResponse = z.infer<
  typeof saveAttemptAnswersResponseSchema
>;

export const submitAttemptHeadersSchema = z.object({
  'idempotency-key': z.string().trim().min(1).max(128).optional(),
});
export type SubmitAttemptHeaders = z.infer<typeof submitAttemptHeadersSchema>;

export const submitAttemptResponseSchema = z
  .object({
    attemptId: z.string().uuid(),
    status: attemptStatusSchema,
    rawScore: z.number().min(0).nullable(),
    maxScore: z.number().min(0),
    correctCount: z.number().int().min(0).nullable(),
    wrongCount: z.number().int().min(0).nullable(),
    blankCount: z.number().int().min(0).nullable(),
    submittedAt: z.string().datetime({ offset: true }),
    finalizedAt: z.string().datetime({ offset: true }),
    serverNow: z.string().datetime({ offset: true }),
    revision: z.number().int().min(0),
    isReplay: z.boolean(),
  })
  .strict()
  .superRefine((data, ctx) => {
    const nullFlags = [
      data.rawScore === null,
      data.correctCount === null,
      data.wrongCount === null,
      data.blankCount === null,
    ];
    if (nullFlags.some(Boolean) && !nullFlags.every(Boolean)) {
      ctx.addIssue({
        code: 'custom',
        message:
          'rawScore, correctCount, wrongCount, and blankCount must all be null or all be non-null',
      });
    }
  });
export type SubmitAttemptResponse = z.infer<typeof submitAttemptResponseSchema>;

const strictIntQueryParam = (fallback: number, min: number, max?: number) => {
  const numSchema =
    max !== undefined
      ? z.number().int().safe().min(min).max(max)
      : z.number().int().safe().min(min);
  return z
    .union([
      z.string().regex(/^\d+$/).transform(Number).pipe(numSchema),
      numSchema,
    ])
    .optional()
    .default(fallback);
};

export const listAttemptsQuerySchema = z.object({
  limit: strictIntQueryParam(20, 1, 50),
  offset: strictIntQueryParam(0, 0, 2_147_483_647),
  status: attemptStatusSchema.optional(),
  mode: attemptModeSchema.optional(),
});
export type ListAttemptsQuery = z.infer<typeof listAttemptsQuerySchema>;

export const attemptHistoryItemSchema = z
  .object({
    attemptId: z.string().uuid(),
    examId: z.string().uuid().nullable(),
    examTitle: z.string().nullable(),
    examVersionId: z.string().uuid().nullable(),
    mode: attemptModeSchema,
    status: attemptStatusSchema,
    startedAt: z.string().datetime({ offset: true }),
    expiresAt: z.string().datetime({ offset: true }).nullable(),
    submittedAt: z.string().datetime({ offset: true }).nullable(),
    finalizedAt: z.string().datetime({ offset: true }).nullable(),
    questionCount: z.number().int().min(0),
    rawScore: z.number().min(0).nullable(),
    maxScore: z.number().min(0),
    correctCount: z.number().int().min(0).nullable(),
    wrongCount: z.number().int().min(0).nullable(),
    blankCount: z.number().int().min(0).nullable(),
    revision: z.number().int().min(0),
  })
  .strict();
export type AttemptHistoryItem = z.infer<typeof attemptHistoryItemSchema>;

export const listAttemptsResponseSchema = z
  .object({
    items: z.array(attemptHistoryItemSchema),
    total: z.number().int().min(0),
    limit: z.number().int().min(1).max(50),
    offset: z.number().int().min(0),
  })
  .strict();
export type ListAttemptsResponse = z.infer<typeof listAttemptsResponseSchema>;

export const attemptReviewQuestionSchema = z
  .object({
    attemptQuestionId: z.string().uuid(),
    sortOrder: z.number().int().positive(),
    points: z.number().positive(),
    subjectCode: z.string().min(1),
    subjectName: z.string().min(1),
    content: z.string(),
    difficulty: z.string().nullable(),
    estimatedSeconds: z.number().int().positive().nullable(),
    groupVersionId: z.string().uuid().nullable(),
    groupTitle: z.string().nullable(),
    groupContent: z.string().nullable(),
    options: z.array(studentAttemptOptionSchema),
    selectedOptionId: z.string().uuid().nullable(),
    isMarked: z.boolean(),
    timeSpentSeconds: z.number().int().min(0),
    answeredAt: z.string().datetime({ offset: true }).nullable(),
    correctOptionId: z.string().uuid().optional(),
    isCorrect: z.boolean().optional(),
    awardedPoints: z.number().min(0).optional(),
    explanation: z.string().nullable().optional(),
    hint: z.string().nullable().optional(),
  })
  .strict();
export type AttemptReviewQuestion = z.infer<typeof attemptReviewQuestionSchema>;

export const attemptReviewResponseSchema = z
  .object({
    attemptId: z.string().uuid(),
    examId: z.string().uuid().nullable(),
    examTitle: z.string().nullable(),
    examVersionId: z.string().uuid().nullable(),
    mode: attemptModeSchema,
    status: z.enum(['EXPIRED', 'GRADED']),
    ...attemptTimingSchema.shape,
    submittedAt: z.string().datetime({ offset: true }).nullable(),
    finalizedAt: z.string().datetime({ offset: true }),
    maxScore: z.number().min(0),
    questionCount: z.number().int().min(0),
    scoreReleased: z.boolean(),
    feedbackReleased: z.boolean(),
    scoreReleaseAt: z.string().datetime({ offset: true }).nullable(),
    feedbackReleaseAt: z.string().datetime({ offset: true }).nullable(),
    revision: z.number().int().min(0),
    rawScore: z.number().min(0).optional(),
    correctCount: z.number().int().min(0).optional(),
    wrongCount: z.number().int().min(0).optional(),
    blankCount: z.number().int().min(0).optional(),
    questions: z.array(attemptReviewQuestionSchema),
  })
  .strict()
  .superRefine((data, ctx) => {
    const scoreKeys = [
      'rawScore',
      'correctCount',
      'wrongCount',
      'blankCount',
    ] as const;
    for (const key of scoreKeys) {
      const present = Object.prototype.hasOwnProperty.call(data, key);
      if (data.scoreReleased && (!present || data[key] === undefined)) {
        ctx.addIssue({
          code: 'custom',
          message: `Missing released score field: ${key}`,
        });
      }
      if (!data.scoreReleased && present) {
        ctx.addIssue({
          code: 'custom',
          message: `Unexpected unreleased score field: ${key}`,
        });
      }
    }

    if (data.feedbackReleased && !data.scoreReleased) {
      ctx.addIssue({
        code: 'custom',
        message: 'feedbackReleased cannot be true before scoreReleased',
      });
    }

    const feedbackKeys = [
      'correctOptionId',
      'isCorrect',
      'awardedPoints',
      'explanation',
      'hint',
    ] as const;
    for (const q of data.questions) {
      for (const key of feedbackKeys) {
        const present = Object.prototype.hasOwnProperty.call(q, key);
        if (data.feedbackReleased && (!present || q[key] === undefined)) {
          ctx.addIssue({
            code: 'custom',
            message: `Missing released feedback field: ${key}`,
          });
        }
        if (!data.feedbackReleased && present) {
          ctx.addIssue({
            code: 'custom',
            message: `Unexpected unreleased feedback field: ${key}`,
          });
        }
      }
    }
  });
export type AttemptReviewResponse = z.infer<typeof attemptReviewResponseSchema>;

export const ATTEMPT_ERRORS = {
  ATTEMPT_FORBIDDEN: {
    status: 403,
    title: 'Bạn không có quyền truy cập lượt làm bài này.',
  },
  ATTEMPT_EXAM_NOT_FOUND: {
    status: 404,
    title: 'Không tìm thấy đề thi đã xuất bản.',
  },
  ATTEMPT_NOT_FOUND: {
    status: 404,
    title: 'Không tìm thấy lượt làm bài.',
  },
  ATTEMPT_IDEMPOTENCY_CONFLICT: {
    status: 409,
    title: 'Idempotency-Key đã được dùng với dữ liệu yêu cầu khác.',
  },
  ATTEMPT_EXAM_NOT_READY: {
    status: 409,
    title: 'Phiên bản đề thi hiện chưa sẵn sàng để bắt đầu làm bài.',
  },
  ATTEMPT_REVISION_CONFLICT: {
    status: 409,
    title: 'Dữ liệu lượt làm đã thay đổi, vui lòng đồng bộ lại revision mới.',
  },
  ATTEMPT_EXPIRED: {
    status: 409,
    title: 'Lượt làm bài đã hết hạn và được chốt bằng dữ liệu đã lưu trước đó.',
  },
  ATTEMPT_MUTATION_CONFLICT: {
    status: 409,
    title: 'mutationId đã được dùng với nội dung lưu đáp án khác.',
  },
  ATTEMPT_ALREADY_FINALIZED: {
    status: 409,
    title: 'Lượt làm bài đã được nộp hoặc chấm nên không thể lưu thêm.',
  },
  ATTEMPT_NOT_FINALIZED: {
    status: 409,
    title: 'Lượt làm bài chưa chốt nên chưa thể xem lại.',
  },
  ATTEMPT_CONFLICT: {
    status: 409,
    title: 'Không thể thao tác lượt làm bài do xung đột trạng thái.',
  },
} as const;

export type AttemptErrorCode = keyof typeof ATTEMPT_ERRORS;

const ATTEMPT_RPC_STATE_MESSAGES: Record<string, AttemptErrorCode> = {
  'idempotency key conflict': 'ATTEMPT_IDEMPOTENCY_CONFLICT',
  'exam version has no questions': 'ATTEMPT_EXAM_NOT_READY',
  'exam contains unpublished question version': 'ATTEMPT_EXAM_NOT_READY',
  'exam contains unpublished question group version': 'ATTEMPT_EXAM_NOT_READY',
  'revision conflict': 'ATTEMPT_REVISION_CONFLICT',
  'mutation payload conflict': 'ATTEMPT_MUTATION_CONFLICT',
  'attempt already finalized': 'ATTEMPT_ALREADY_FINALIZED',
  'attempt not finalized': 'ATTEMPT_NOT_FINALIZED',
};

const ATTEMPT_RPC_NOT_FOUND_MESSAGES: Record<string, AttemptErrorCode> = {
  'attempt not found': 'ATTEMPT_NOT_FOUND',
  'exam not found': 'ATTEMPT_EXAM_NOT_FOUND',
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
      return (
        ATTEMPT_RPC_NOT_FOUND_MESSAGES[normalized] ?? 'ATTEMPT_EXAM_NOT_FOUND'
      );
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
