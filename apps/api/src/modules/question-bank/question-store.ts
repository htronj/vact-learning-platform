import { createClient, type PostgrestError } from '@supabase/supabase-js';
import {
  authoringQuestionOptionSchema,
  questionDifficultySchema,
  questionStatusSchema,
  resolveQuestionPublishError,
  type AuthoringQuestion,
  type AuthoringQuestionsResponse,
  type CreateQuestionVersionResponse,
  type ImportQuestionDraftsBody,
  type ImportQuestionDraftsResponse,
  type PublishQuestionResponse,
  type QuestionPublishErrorCode,
  type QuestionVersion,
  type QuestionVersionsResponse,
  type SaveQuestionDraftBody,
  type SaveQuestionDraftResponse,
} from '@vact/contracts';
import type { Database } from '@vact/shared';
import { z } from 'zod';
import type { SupabaseBindings } from '../../infrastructure/preview-examples';

const saveDraftRowSchema = z
  .object({
    question_id: z.string().uuid(),
    question_version_id: z.string().uuid(),
    version_no: z.number().int().positive(),
    status: questionStatusSchema,
  })
  .transform(
    (row): SaveQuestionDraftResponse => ({
      questionId: row.question_id,
      questionVersionId: row.question_version_id,
      versionNo: row.version_no,
      status: row.status,
    }),
  );

const authoringRowSchema = z
  .object({
    question_id: z.string().uuid(),
    question_version_id: z.string().uuid(),
    version_no: z.number().int().positive(),
    subject_id: z.string().uuid(),
    content: z.string().min(1),
    difficulty: questionDifficultySchema.nullable(),
    explanation: z.string().nullable(),
    hint: z.string().nullable(),
    estimated_seconds: z.number().int().positive().nullable(),
    status: questionStatusSchema,
    created_by: z.string().uuid(),
    created_at: z.string(),
    updated_at: z.string(),
    options: z.array(authoringQuestionOptionSchema),
    correct_option_index: z.number().int().positive().nullable(),
  })
  .transform(
    (row): AuthoringQuestion => ({
      questionId: row.question_id,
      questionVersionId: row.question_version_id,
      versionNo: row.version_no,
      subjectId: row.subject_id,
      content: row.content,
      difficulty: row.difficulty,
      explanation: row.explanation,
      hint: row.hint,
      estimatedSeconds: row.estimated_seconds,
      status: row.status,
      createdBy: row.created_by,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      options: row.options,
      correctOptionIndex: row.correct_option_index,
    }),
  );

const createVersionRowSchema = z
  .object({
    question_id: z.string().uuid(),
    question_version_id: z.string().uuid(),
    version_no: z.number().int().positive(),
    version_status: questionStatusSchema,
  })
  .transform(
    (row): CreateQuestionVersionResponse => ({
      questionId: row.question_id,
      questionVersionId: row.question_version_id,
      versionNo: row.version_no,
      versionStatus: row.version_status,
    }),
  );

const questionVersionRowSchema = z
  .object({
    question_version_id: z.string().uuid(),
    version_no: z.number().int().positive(),
    version_status: questionStatusSchema,
    subject_id: z.string().uuid(),
    content: z.string().min(1),
    difficulty: questionDifficultySchema.nullable(),
    explanation: z.string().nullable(),
    hint: z.string().nullable(),
    estimated_seconds: z.number().int().positive().nullable(),
    created_at: z.string(),
    options: z.array(authoringQuestionOptionSchema),
    correct_option_index: z.number().int().positive().nullable(),
  })
  .transform(
    (row): QuestionVersion => ({
      questionVersionId: row.question_version_id,
      versionNo: row.version_no,
      versionStatus: row.version_status,
      subjectId: row.subject_id,
      content: row.content,
      difficulty: row.difficulty,
      explanation: row.explanation,
      hint: row.hint,
      estimatedSeconds: row.estimated_seconds,
      createdAt: row.created_at,
      options: row.options,
      correctOptionIndex: row.correct_option_index,
    }),
  );

const publishQuestionRowSchema = z
  .object({
    question_id: z.string().uuid(),
    question_version_id: z.string().uuid(),
    version_no: z.number().int().positive(),
    version_status: questionStatusSchema,
    question_status: questionStatusSchema,
  })
  .transform(
    (row): PublishQuestionResponse => ({
      questionId: row.question_id,
      questionVersionId: row.question_version_id,
      versionNo: row.version_no,
      versionStatus: row.version_status,
      questionStatus: row.question_status,
    }),
  );

const importQuestionDraftsRowSchema = z
  .object({
    job_id: z.string().uuid(),
    replayed: z.boolean(),
    total_rows: z.number().int().nonnegative(),
    created_count: z.number().int().nonnegative(),
    skipped_count: z.number().int().nonnegative(),
    created_question_ids: z.array(z.string().uuid()),
    skipped_row_numbers: z.array(z.number().int().positive()),
  })
  .transform(
    (row): ImportQuestionDraftsResponse => ({
      jobId: row.job_id,
      replayed: row.replayed,
      totalRows: row.total_rows,
      createdCount: row.created_count,
      skippedCount: row.skipped_count,
      createdQuestionIds: row.created_question_ids,
      skippedRowNumbers: row.skipped_row_numbers,
    }),
  );

export type QuestionFailure =
  | 'forbidden'
  | 'missing'
  | 'invalid'
  | 'not_draft'
  | 'subject_conflict'
  | 'unavailable';

export type QuestionPublishResult =
  | { kind: 'ok'; data: PublishQuestionResponse }
  | { kind: 'publish_error'; code: QuestionPublishErrorCode }
  | { kind: 'invalid' }
  | { kind: 'unavailable' };

type QuestionResult<T> = { kind: 'ok'; data: T } | { kind: QuestionFailure };

function mapRpcError(error: PostgrestError): QuestionFailure {
  switch (error.code) {
    case '42501':
      return 'forbidden';
    case 'P0002':
      return 'missing';
    case '55000':
    case '23505':
      return 'not_draft';
    case '23503':
      return 'subject_conflict';
    case '22023':
    case '22003':
    case '23514':
    case '23502':
      return 'invalid';
    default:
      return 'unavailable';
  }
}

export function createQuestionStore(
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

  async function saveDraft(
    input: SaveQuestionDraftBody,
    questionId?: string,
  ): Promise<QuestionResult<SaveQuestionDraftResponse>> {
    const { data, error } = await client.rpc('save_question_draft', {
      p_subject_id: input.subjectId,
      p_content: input.content,
      p_options: input.options,
      p_correct_option_index: input.correctOptionIndex,
      ...(questionId ? { p_question_id: questionId } : {}),
      ...(input.difficulty !== undefined && input.difficulty !== null
        ? { p_difficulty: input.difficulty }
        : {}),
      ...(input.explanation !== undefined && input.explanation !== null
        ? { p_explanation: input.explanation }
        : {}),
      ...(input.hint !== undefined && input.hint !== null
        ? { p_hint: input.hint }
        : {}),
      ...(input.estimatedSeconds !== undefined &&
      input.estimatedSeconds !== null
        ? { p_estimated_seconds: input.estimatedSeconds }
        : {}),
    });

    if (error) return { kind: mapRpcError(error) };
    const first = Array.isArray(data) ? data[0] : data;
    const parsed = saveDraftRowSchema.safeParse(first);
    return parsed.success
      ? { kind: 'ok', data: parsed.data }
      : { kind: 'unavailable' };
  }

  return {
    async list(): Promise<QuestionResult<AuthoringQuestionsResponse>> {
      const { data, error } = await client.rpc('list_authoring_questions');
      if (error) return { kind: mapRpcError(error) };
      const parsed = z.array(authoringRowSchema).safeParse(data);
      return parsed.success
        ? { kind: 'ok', data: { items: parsed.data } }
        : { kind: 'unavailable' };
    },
    createDraft(input: SaveQuestionDraftBody) {
      return saveDraft(input);
    },
    updateDraft(questionId: string, input: SaveQuestionDraftBody) {
      return saveDraft(input, questionId);
    },
    async listVersions(
      questionId: string,
    ): Promise<QuestionResult<QuestionVersionsResponse>> {
      const { data, error } = await client.rpc('list_question_versions', {
        p_question_id: questionId,
      });
      if (error) return { kind: mapRpcError(error) };
      const parsed = z.array(questionVersionRowSchema).safeParse(data);
      return parsed.success
        ? { kind: 'ok', data: { items: parsed.data } }
        : { kind: 'unavailable' };
    },
    async createVersion(
      questionId: string,
    ): Promise<QuestionResult<CreateQuestionVersionResponse>> {
      const { data, error } = await client.rpc('create_question_version', {
        p_question_id: questionId,
      });
      if (error) return { kind: mapRpcError(error) };
      const first = Array.isArray(data) ? data[0] : data;
      const parsed = createVersionRowSchema.safeParse(first);
      return parsed.success
        ? { kind: 'ok', data: parsed.data }
        : { kind: 'unavailable' };
    },
    async publishQuestion(questionId: string): Promise<QuestionPublishResult> {
      const { data, error } = await client.rpc('publish_question', {
        p_question_id: questionId,
      });
      if (error) {
        if (
          error.code === '22023' ||
          error.code === '23514' ||
          error.code === '23502'
        ) {
          return { kind: 'invalid' };
        }
        const businessCode = resolveQuestionPublishError(
          error.code,
          error.message,
        );
        return businessCode
          ? { kind: 'publish_error', code: businessCode }
          : { kind: 'unavailable' };
      }
      const first = Array.isArray(data) ? data[0] : data;
      const parsed = publishQuestionRowSchema.safeParse(first);
      return parsed.success
        ? { kind: 'ok', data: parsed.data }
        : { kind: 'unavailable' };
    },
    async importDrafts(
      input: ImportQuestionDraftsBody,
    ): Promise<QuestionResult<ImportQuestionDraftsResponse>> {
      const { data, error } = await client.rpc('import_question_drafts', {
        p_idempotency_key: input.idempotencyKey,
        p_file_name: input.fileName,
        p_source_format: input.sourceFormat,
        p_items: input.items,
      });
      if (error) return { kind: mapRpcError(error) };
      const first = Array.isArray(data) ? data[0] : data;
      const parsed = importQuestionDraftsRowSchema.safeParse(first);
      return parsed.success
        ? { kind: 'ok', data: parsed.data }
        : { kind: 'unavailable' };
    },
  };
}
