import { z } from 'zod';

export const examIdParamsSchema = z.object({
  examId: z.string().uuid(),
});

export const examTypeSchema = z.enum([
  'full_mock',
  'section_mock',
  'topic_practice',
  'diagnostic',
]);
export type ExamType = z.infer<typeof examTypeSchema>;

export const examStatusSchema = z.enum(['draft', 'published', 'archived']);
export type ExamStatus = z.infer<typeof examStatusSchema>;

export const examScoringMethodSchema = z.enum(['vact_standard', 'topic_unit']);
export type ExamScoringMethod = z.infer<typeof examScoringMethodSchema>;

const strictIntParam = (fallback: number, min: number, max?: number) => {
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

export const listExamsQuerySchema = z.object({
  status: examStatusSchema.optional(),
  limit: strictIntParam(20, 1, 50),
  offset: strictIntParam(0, 0),
});
export type ListExamsQuery = z.infer<typeof listExamsQuerySchema>;

export const examDetailQuerySchema = z.object({
  versionId: z.string().uuid().optional(),
});
export type ExamDetailQuery = z.infer<typeof examDetailQuerySchema>;

export const examSummarySchema = z.object({
  examId: z.string().uuid(),
  title: z.string().min(1),
  description: z.string().nullable(),
  examType: examTypeSchema,
  status: examStatusSchema,
  createdBy: z.string().uuid(),
  createdAt: z.string().datetime({ offset: true }),
  updatedAt: z.string().datetime({ offset: true }),
  versionId: z.string().uuid().nullable(),
  versionNo: z.number().int().positive().nullable(),
  versionStatus: examStatusSchema.nullable(),
  durationMinutes: z.number().int().positive().nullable(),
  scoringMethod: examScoringMethodSchema.nullable(),
  publishedAt: z.string().datetime({ offset: true }).nullable(),
  sectionCount: z.number().int().min(0),
  questionCount: z.number().int().min(0),
  totalPoints: z.number().min(0),
});
export type ExamSummary = z.infer<typeof examSummarySchema>;

export const listExamsResponseSchema = z.object({
  items: z.array(examSummarySchema),
  total: z.number().int().min(0),
  limit: z.number().int().min(1).max(50),
  offset: z.number().int().min(0),
});
export type ListExamsResponse = z.infer<typeof listExamsResponseSchema>;

export const examQuestionOptionSchema = z
  .object({
    id: z.string().uuid(),
    content: z.string(),
    sortOrder: z.number().int().positive(),
  })
  .strict();
export type ExamQuestionOption = z.infer<typeof examQuestionOptionSchema>;

export const examDetailQuestionSchema = z
  .object({
    id: z.string().uuid(),
    questionVersionId: z.string().uuid(),
    questionId: z.string().uuid(),
    content: z.string(),
    difficulty: z.string().nullable(),
    estimatedSeconds: z.number().int().positive().nullable(),
    points: z.number().positive(),
    sortOrder: z.number().int().positive(),
    groupVersionId: z.string().uuid().nullable(),
    groupTitle: z.string().nullable(),
    groupContent: z.string().nullable(),
    options: z.array(examQuestionOptionSchema),
  })
  .strict();
export type ExamDetailQuestion = z.infer<typeof examDetailQuestionSchema>;

export const examDetailSectionSchema = z
  .object({
    id: z.string().uuid(),
    subjectId: z.string().uuid(),
    subjectCode: z.string().min(1),
    subjectName: z.string().min(1),
    title: z.string().min(1),
    sortOrder: z.number().int().positive(),
    questions: z.array(examDetailQuestionSchema),
  })
  .strict();
export type ExamDetailSection = z.infer<typeof examDetailSectionSchema>;

export const examDetailResponseSchema = z
  .object({
    examId: z.string().uuid(),
    title: z.string().min(1),
    description: z.string().nullable(),
    examType: examTypeSchema,
    status: examStatusSchema,
    createdBy: z.string().uuid(),
    createdAt: z.string().datetime({ offset: true }),
    updatedAt: z.string().datetime({ offset: true }),
    versionId: z.string().uuid(),
    versionNo: z.number().int().positive(),
    versionStatus: examStatusSchema,
    durationMinutes: z.number().int().positive().nullable(),
    scoringMethod: examScoringMethodSchema,
    publishedAt: z.string().datetime({ offset: true }).nullable(),
    sectionCount: z.number().int().min(0),
    questionCount: z.number().int().min(0),
    totalPoints: z.number().min(0),
    sections: z.array(examDetailSectionSchema),
  })
  .strict();
export type ExamDetailResponse = z.infer<typeof examDetailResponseSchema>;

export const publishExamResponseSchema = z.object({
  examId: z.string().uuid(),
  examVersionId: z.string().uuid(),
  versionNo: z.number().int().positive(),
  versionStatus: z.literal('published'),
  examStatus: z.literal('published'),
  publishedAt: z.string().datetime({ offset: true }),
  sectionCount: z.number().int().positive(),
  questionCount: z.number().int().positive(),
  totalPoints: z.number().positive(),
});
export type PublishExamResponse = z.infer<typeof publishExamResponseSchema>;

export const createExamVersionResponseSchema = z.object({
  examId: z.string().uuid(),
  examVersionId: z.string().uuid(),
  versionNo: z.number().int().positive(),
  versionStatus: z.literal('draft'),
  sourceVersionId: z.string().uuid(),
});
export type CreateExamVersionResponse = z.infer<
  typeof createExamVersionResponseSchema
>;

export const EXAM_PUBLISH_ERRORS = {
  EXAM_FORBIDDEN: {
    status: 403,
    title: 'Bạn không có quyền thao tác với đề thi này.',
  },
  EXAM_NOT_FOUND: { status: 404, title: 'Không tìm thấy đề thi.' },
  EXAM_ARCHIVED: {
    status: 409,
    title: 'Đề thi đã lưu trữ nên không thể xuất bản hoặc tạo phiên bản mới.',
  },
  EXAM_NO_DRAFT_VERSION: {
    status: 409,
    title: 'Đề thi không có phiên bản nháp để xuất bản.',
  },
  EXAM_ACTIVE_DRAFT_EXISTS: {
    status: 409,
    title: 'Đề thi đã có một phiên bản nháp đang mở.',
  },
  EXAM_NO_PUBLISHED_VERSION: {
    status: 409,
    title: 'Chưa có phiên bản đã xuất bản để nhân bản.',
  },
  EXAM_PUBLISH_CONFLICT: {
    status: 409,
    title: 'Trạng thái đề thi không cho phép thực hiện thao tác này.',
  },
  EXAM_EMPTY_SECTIONS: {
    status: 422,
    title: 'Đề thi phải có ít nhất một phần thi (exam section).',
  },
  EXAM_EMPTY_SECTION_QUESTIONS: {
    status: 422,
    title: 'Mỗi phần thi phải có ít nhất một câu hỏi.',
  },
  EXAM_UNPUBLISHED_QUESTION: {
    status: 422,
    title: 'Đề thi chứa câu hỏi chưa được xuất bản.',
  },
  EXAM_UNPUBLISHED_GROUP: {
    status: 422,
    title: 'Đề thi chứa cụm dữ kiện chung chưa được xuất bản.',
  },
  EXAM_DUPLICATE_QUESTION: {
    status: 422,
    title: 'Đề thi có câu hỏi bị trùng lặp trong cùng phiên bản.',
  },
  EXAM_SUBJECT_MISMATCH: {
    status: 422,
    title: 'Có câu hỏi không khớp môn học với phần thi được gắn.',
  },
} as const;

export type ExamPublishErrorCode = keyof typeof EXAM_PUBLISH_ERRORS;

const EXAM_RPC_STATE_MESSAGES: Record<string, ExamPublishErrorCode> = {
  'archived exams cannot be published': 'EXAM_ARCHIVED',
  'archived exams cannot be versioned': 'EXAM_ARCHIVED',
  'no draft exam version to publish': 'EXAM_NO_DRAFT_VERSION',
  'exam already has an active draft version': 'EXAM_ACTIVE_DRAFT_EXISTS',
  'no published exam version to clone': 'EXAM_NO_PUBLISHED_VERSION',
  'exam version must have at least one section': 'EXAM_EMPTY_SECTIONS',
  'exam section must have at least one question':
    'EXAM_EMPTY_SECTION_QUESTIONS',
  'exam contains unpublished question version': 'EXAM_UNPUBLISHED_QUESTION',
  'exam contains unpublished question group version': 'EXAM_UNPUBLISHED_GROUP',
  'exam version contains duplicate question': 'EXAM_DUPLICATE_QUESTION',
  'exam question subject does not match section subject':
    'EXAM_SUBJECT_MISMATCH',
};

export function resolveExamRpcError(error: {
  code?: string;
  message?: string;
}): ExamPublishErrorCode | 'invalid' | 'unavailable' {
  const code = error.code ?? '';
  const normalized = (error.message ?? '').trim().toLowerCase();

  switch (code) {
    case '42501':
      return 'EXAM_FORBIDDEN';
    case 'P0002':
      return 'EXAM_NOT_FOUND';
    case '23505':
      return 'EXAM_ACTIVE_DRAFT_EXISTS';
    case '22023':
    case '22P02':
    case '22003':
    case '23514':
    case '23502':
      return 'invalid';
    case '55000':
      return EXAM_RPC_STATE_MESSAGES[normalized] ?? 'EXAM_PUBLISH_CONFLICT';
    default:
      return 'unavailable';
  }
}
