import { createClient } from '@supabase/supabase-js';
import {
  EXAM_PUBLISH_ERRORS,
  resolveExamRpcError,
  type CreateExamVersionResponse,
  type ExamPublishErrorCode,
  type PublishExamResponse,
} from '@vact/contracts';
import type { Database } from '@vact/shared';
import { z } from 'zod';
import type { SupabaseBindings } from '../../infrastructure/preview-examples';

export type ExamFailure = ExamPublishErrorCode | 'invalid' | 'unavailable';

export type ExamResult<T> =
  { ok: true; data: T } | { ok: false; kind: ExamFailure };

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
    total_points: z.coerce.number().finite().positive(),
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
