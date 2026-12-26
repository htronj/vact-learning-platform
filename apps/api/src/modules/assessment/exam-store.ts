import { createClient } from '@supabase/supabase-js';
import {
  EXAM_PUBLISH_ERRORS,
  examScoringMethodSchema,
  examStatusSchema,
  examTypeSchema,
  resolveExamRpcError,
  type CreateExamVersionResponse,
  type ExamDetailResponse,
  type ExamPublishErrorCode,
  type ExamSummary,
  type ListExamsQuery,
  type ListExamsResponse,
  type PublishExamResponse,
} from '@vact/contracts';
import type { Database } from '@vact/shared';
import { z } from 'zod';
import type { SupabaseBindings } from '../../infrastructure/preview-examples';

export type ExamFailure = ExamPublishErrorCode | 'invalid' | 'unavailable';

export type ExamResult<T> =
  { ok: true; data: T } | { ok: false; kind: ExamFailure };

const numericPositiveSchema = z
  .union([z.number(), z.string().regex(/^\d+(\.\d+)?$/)])
  .transform(Number)
  .pipe(z.number().finite().positive());

const numericNonNegativeSchema = z
  .union([z.number(), z.string().regex(/^\d+(\.\d+)?$/)])
  .transform(Number)
  .pipe(z.number().finite().min(0));

const publishExamRowSchema = z
  .object({
    exam_id: z.string().uuid(),
    exam_version_id: z.string().uuid(),
    version_no: z.number().int().positive(),
    version_status: z.literal('published'),
    exam_status: z.literal('published'),
    published_at: z.string().datetime({ offset: true }),
    section_count: z.number().int().positive(),
    question_count: z.number().int().positive(),
    total_points: numericPositiveSchema,
  })
  .transform((row): PublishExamResponse => ({
    examId: row.exam_id,
    examVersionId: row.exam_version_id,
    versionNo: row.version_no,
    versionStatus: row.version_status,
    examStatus: row.exam_status,
    publishedAt: row.published_at,
    sectionCount: row.section_count,
    questionCount: row.question_count,
    totalPoints: row.total_points,
  }));

const createExamVersionRowSchema = z
  .object({
    exam_id: z.string().uuid(),
    exam_version_id: z.string().uuid(),
    version_no: z.number().int().positive(),
    version_status: z.literal('draft'),
    source_version_id: z.string().uuid(),
  })
  .transform((row): CreateExamVersionResponse => ({
    examId: row.exam_id,
    examVersionId: row.exam_version_id,
    versionNo: row.version_no,
    versionStatus: row.version_status,
    sourceVersionId: row.source_version_id,
  }));

const listExamRowSchema = z
  .object({
    exam_id: z.string().uuid(),
    title: z.string().min(1),
    description: z.string().nullable(),
    exam_type: examTypeSchema,
    status: examStatusSchema,
    created_by: z.string().uuid(),
    created_at: z.string().datetime({ offset: true }),
    updated_at: z.string().datetime({ offset: true }),
    version_id: z.string().uuid().nullable(),
    version_no: z.number().int().positive().nullable(),
    version_status: examStatusSchema.nullable(),
    duration_minutes: z.number().int().positive().nullable(),
    scoring_method: examScoringMethodSchema.nullable(),
    published_at: z.string().datetime({ offset: true }).nullable(),
    section_count: z.number().int().min(0),
    question_count: z.number().int().min(0),
    total_points: numericNonNegativeSchema,
    total_count: z
      .union([z.number(), z.string().regex(/^\d+$/)])
      .transform(Number)
      .pipe(z.number().int().safe().min(0)),
  })
  .strict()
  .transform((row): { summary: ExamSummary; totalCount: number } => ({
    summary: {
      examId: row.exam_id,
      title: row.title,
      description: row.description,
      examType: row.exam_type,
      status: row.status,
      createdBy: row.created_by,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      versionId: row.version_id,
      versionNo: row.version_no,
      versionStatus: row.version_status,
      durationMinutes: row.duration_minutes,
      scoringMethod: row.scoring_method,
      publishedAt: row.published_at,
      sectionCount: row.section_count,
      questionCount: row.question_count,
      totalPoints: row.total_points,
    },
    totalCount: row.total_count,
  }));

const examOptionRowSchema = z
  .object({
    id: z.string().uuid(),
    content: z.string(),
    sort_order: z.number().int().positive(),
  })
  .strict();

const examDetailQuestionRowSchema = z
  .object({
    id: z.string().uuid(),
    question_version_id: z.string().uuid(),
    question_id: z.string().uuid(),
    content: z.string(),
    difficulty: z.string().nullable(),
    estimated_seconds: z.number().int().positive().nullable(),
    points: numericPositiveSchema,
    sort_order: z.number().int().positive(),
    group_version_id: z.string().uuid().nullable(),
    group_title: z.string().nullable(),
    group_content: z.string().nullable(),
    options: z.array(examOptionRowSchema),
  })
  .strict();

const examDetailSectionRowSchema = z
  .object({
    id: z.string().uuid(),
    subject_id: z.string().uuid(),
    subject_code: z.string().min(1),
    subject_name: z.string().min(1),
    title: z.string().min(1),
    sort_order: z.number().int().positive(),
    questions: z.array(examDetailQuestionRowSchema),
  })
  .strict();

const examDetailRowSchema = z
  .object({
    exam_id: z.string().uuid(),
    title: z.string().min(1),
    description: z.string().nullable(),
    exam_type: examTypeSchema,
    status: examStatusSchema,
    created_by: z.string().uuid(),
    created_at: z.string().datetime({ offset: true }),
    updated_at: z.string().datetime({ offset: true }),
    version_id: z.string().uuid(),
    version_no: z.number().int().positive(),
    version_status: examStatusSchema,
    duration_minutes: z.number().int().positive().nullable(),
    scoring_method: examScoringMethodSchema,
    published_at: z.string().datetime({ offset: true }).nullable(),
    section_count: z.number().int().min(0),
    question_count: z.number().int().min(0),
    total_points: numericNonNegativeSchema,
    sections: z.array(examDetailSectionRowSchema),
  })
  .strict()
  .transform((row): ExamDetailResponse => ({
    examId: row.exam_id,
    title: row.title,
    description: row.description,
    examType: row.exam_type,
    status: row.status,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    versionId: row.version_id,
    versionNo: row.version_no,
    versionStatus: row.version_status,
    durationMinutes: row.duration_minutes,
    scoringMethod: row.scoring_method,
    publishedAt: row.published_at,
    sectionCount: row.section_count,
    questionCount: row.question_count,
    totalPoints: row.total_points,
    sections: row.sections.map((section) => ({
      id: section.id,
      subjectId: section.subject_id,
      subjectCode: section.subject_code,
      subjectName: section.subject_name,
      title: section.title,
      sortOrder: section.sort_order,
      questions: section.questions.map((q) => ({
        id: q.id,
        questionVersionId: q.question_version_id,
        questionId: q.question_id,
        content: q.content,
        difficulty: q.difficulty,
        estimatedSeconds: q.estimated_seconds,
        points: q.points,
        sortOrder: q.sort_order,
        groupVersionId: q.group_version_id,
        groupTitle: q.group_title,
        groupContent: q.group_content,
        options: q.options.map((opt) => ({
          id: opt.id,
          content: opt.content,
          sortOrder: opt.sort_order,
        })),
      })),
    })),
  }));

export function isExamPublishErrorCode(
  kind: ExamFailure,
): kind is ExamPublishErrorCode {
  return Object.prototype.hasOwnProperty.call(EXAM_PUBLISH_ERRORS, kind);
}

export function createExamStore(
  env: SupabaseBindings | undefined,
  accessToken: string,
) {
  if (!env?.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) return null;

  const client = createClient<Database>(
    env.SUPABASE_URL,
    env.SUPABASE_PUBLISHABLE_KEY,
    {
      accessToken: async () => accessToken,
    },
  ).schema('api');

  return {
    async listExams(
      query: ListExamsQuery,
    ): Promise<ExamResult<ListExamsResponse>> {
      const { data, error } = await client.rpc('list_exams', {
        ...(query.status ? { p_status: query.status } : {}),
        p_limit: query.limit,
        p_offset: query.offset,
      });
      if (error) {
        return { ok: false, kind: resolveExamRpcError(error) };
      }
      const rows = z.array(listExamRowSchema).safeParse(data ?? []);
      if (!rows.success) {
        return { ok: false, kind: 'unavailable' };
      }
      let total = rows.data[0]?.totalCount ?? 0;
      if (rows.data.length === 0 && query.offset > 0) {
        const probe = await client.rpc('list_exams', {
          ...(query.status ? { p_status: query.status } : {}),
          p_limit: 1,
          p_offset: 0,
        });
        if (probe.error) {
          return { ok: false, kind: resolveExamRpcError(probe.error) };
        }
        const probeRows = z
          .array(listExamRowSchema)
          .safeParse(probe.data ?? []);
        if (!probeRows.success) {
          return { ok: false, kind: 'unavailable' };
        }
        total = probeRows.data[0]?.totalCount ?? 0;
      }
      return {
        ok: true,
        data: {
          items: rows.data.map((r) => r.summary),
          total,
          limit: query.limit,
          offset: query.offset,
        },
      };
    },

    async getExamDetail(
      examId: string,
      versionId?: string,
    ): Promise<ExamResult<ExamDetailResponse>> {
      const { data, error } = await client.rpc('get_exam_detail', {
        p_exam_id: examId,
        ...(versionId ? { p_version_id: versionId } : {}),
      });
      if (error) {
        return { ok: false, kind: resolveExamRpcError(error) };
      }
      const parsed = examDetailRowSchema.safeParse(data);
      if (!parsed.success) {
        return { ok: false, kind: 'unavailable' };
      }
      return { ok: true, data: parsed.data };
    },

    async publishExam(
      examId: string,
    ): Promise<ExamResult<PublishExamResponse>> {
      const { data, error } = await client.rpc('publish_exam', {
        p_exam_id: examId,
      });
      if (error) {
        return { ok: false, kind: resolveExamRpcError(error) };
      }
      const row = Array.isArray(data) ? data[0] : data;
      const parsed = publishExamRowSchema.safeParse(row);
      if (!parsed.success) {
        return { ok: false, kind: 'unavailable' };
      }
      return { ok: true, data: parsed.data };
    },

    async createExamVersion(
      examId: string,
    ): Promise<ExamResult<CreateExamVersionResponse>> {
      const { data, error } = await client.rpc('create_exam_version', {
        p_exam_id: examId,
      });
      if (error) {
        return { ok: false, kind: resolveExamRpcError(error) };
      }
      const row = Array.isArray(data) ? data[0] : data;
      const parsed = createExamVersionRowSchema.safeParse(row);
      if (!parsed.success) {
        return { ok: false, kind: 'unavailable' };
      }
      return { ok: true, data: parsed.data };
    },
  };
}
