import { createClient, type PostgrestError } from '@supabase/supabase-js';
import {
  authoringQuestionOptionSchema,
  questionDifficultySchema,
  questionStatusSchema,
  type AuthoringQuestion,
  type AuthoringQuestionsResponse,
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

export type QuestionFailure =
  | 'forbidden'
  | 'missing'
  | 'invalid'
  | 'not_draft'
  | 'subject_conflict'
  | 'unavailable';

type QuestionResult<T> = { kind: 'ok'; data: T } | { kind: QuestionFailure };

function mapRpcError(error: PostgrestError): QuestionFailure {
  switch (error.code) {
    case '42501':
      return 'forbidden';
    case 'P0002':
      return 'missing';
    case '55000':
      return 'not_draft';
    case '23503':
      return 'subject_conflict';
    case '22023':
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
  };
}
