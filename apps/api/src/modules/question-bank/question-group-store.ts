import { createClient, type PostgrestError } from '@supabase/supabase-js';
import {
  questionStatusSchema,
  type CreateQuestionGroupVersionResponse,
  type QuestionGroupSummary,
  type QuestionGroupVersion,
  type QuestionGroupVersionsResponse,
  type QuestionGroupsResponse,
  type SaveQuestionGroupDraftBody,
  type SaveQuestionGroupDraftResponse,
} from '@vact/contracts';
import type { Database } from '@vact/shared';
import { z } from 'zod';
import type { SupabaseBindings } from '../../infrastructure/preview-examples';

const saveGroupDraftRowSchema = z
  .object({
    group_id: z.string().uuid(),
    group_version_id: z.string().uuid(),
    version_no: z.number().int().positive(),
    version_status: questionStatusSchema,
    status: questionStatusSchema,
  })
  .transform(
    (row): SaveQuestionGroupDraftResponse => ({
      groupId: row.group_id,
      groupVersionId: row.group_version_id,
      versionNo: row.version_no,
      versionStatus: row.version_status,
      status: row.status,
    }),
  );

const createGroupVersionRowSchema = z
  .object({
    group_id: z.string().uuid(),
    group_version_id: z.string().uuid(),
    version_no: z.number().int().positive(),
    version_status: questionStatusSchema,
  })
  .transform(
    (row): CreateQuestionGroupVersionResponse => ({
      groupId: row.group_id,
      groupVersionId: row.group_version_id,
      versionNo: row.version_no,
      versionStatus: row.version_status,
    }),
  );

const groupSummaryRowSchema = z
  .object({
    group_id: z.string().uuid(),
    group_version_id: z.string().uuid(),
    version_no: z.number().int().positive(),
    version_status: questionStatusSchema,
    title: z.string().nullable(),
    content: z.string().min(1),
    status: questionStatusSchema,
    created_by: z.string().uuid(),
    created_at: z.string(),
    updated_at: z.string(),
    question_count: z.number().int().nonnegative(),
  })
  .transform(
    (row): QuestionGroupSummary => ({
      groupId: row.group_id,
      groupVersionId: row.group_version_id,
      versionNo: row.version_no,
      versionStatus: row.version_status,
      title: row.title,
      content: row.content,
      status: row.status,
      createdBy: row.created_by,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      questionCount: row.question_count,
    }),
  );

const groupVersionRowSchema = z
  .object({
    group_version_id: z.string().uuid(),
    version_no: z.number().int().positive(),
    version_status: questionStatusSchema,
    title: z.string().nullable(),
    content: z.string().min(1),
    created_at: z.string(),
    question_count: z.number().int().nonnegative(),
  })
  .transform(
    (row): QuestionGroupVersion => ({
      groupVersionId: row.group_version_id,
      versionNo: row.version_no,
      versionStatus: row.version_status,
      title: row.title,
      content: row.content,
      createdAt: row.created_at,
      questionCount: row.question_count,
    }),
  );

export type QuestionGroupFailure =
  | 'forbidden'
  | 'missing'
  | 'invalid'
  | 'not_draft'
  | 'unavailable';

type QuestionGroupResult<T> =
  | { kind: 'ok'; data: T }
  | { kind: QuestionGroupFailure };

function mapRpcError(error: PostgrestError): QuestionGroupFailure {
  switch (error.code) {
    case '42501':
      return 'forbidden';
    case 'P0002':
      return 'missing';
    case '55000':
    case '23505':
      return 'not_draft';
    case '22023':
    case '23514':
    case '23502':
      return 'invalid';
    default:
      return 'unavailable';
  }
}

export function createQuestionGroupStore(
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
    input: SaveQuestionGroupDraftBody,
    groupId?: string,
  ): Promise<QuestionGroupResult<SaveQuestionGroupDraftResponse>> {
    const cleanTitle =
      input.title !== undefined &&
      input.title !== null &&
      input.title.trim().length > 0
        ? input.title.trim()
        : undefined;

    const { data, error } = await client.rpc('save_question_group_draft', {
      p_content: input.content,
      ...(cleanTitle !== undefined ? { p_title: cleanTitle } : {}),
      ...(groupId ? { p_group_id: groupId } : {}),
    });

    if (error) return { kind: mapRpcError(error) };
    const first = Array.isArray(data) ? data[0] : data;
    const parsed = saveGroupDraftRowSchema.safeParse(first);
    return parsed.success
      ? { kind: 'ok', data: parsed.data }
      : { kind: 'unavailable' };
  }

  return {
    async list(): Promise<QuestionGroupResult<QuestionGroupsResponse>> {
      const { data, error } = await client.rpc('list_question_groups');
      if (error) return { kind: mapRpcError(error) };
      const parsed = z.array(groupSummaryRowSchema).safeParse(data);
      return parsed.success
        ? { kind: 'ok', data: { items: parsed.data } }
        : { kind: 'unavailable' };
    },
    createDraft(input: SaveQuestionGroupDraftBody) {
      return saveDraft(input);
    },
    updateDraft(groupId: string, input: SaveQuestionGroupDraftBody) {
      return saveDraft(input, groupId);
    },
    async createVersion(
      groupId: string,
    ): Promise<QuestionGroupResult<CreateQuestionGroupVersionResponse>> {
      const { data, error } = await client.rpc(
        'create_question_group_version',
        { p_group_id: groupId },
      );
      if (error) return { kind: mapRpcError(error) };
      const first = Array.isArray(data) ? data[0] : data;
      const parsed = createGroupVersionRowSchema.safeParse(first);
      return parsed.success
        ? { kind: 'ok', data: parsed.data }
        : { kind: 'unavailable' };
    },
    async listVersions(
      groupId: string,
    ): Promise<QuestionGroupResult<QuestionGroupVersionsResponse>> {
      const { data, error } = await client.rpc('list_question_group_versions', {
        p_group_id: groupId,
      });
      if (error) return { kind: mapRpcError(error) };
      const parsed = z.array(groupVersionRowSchema).safeParse(data);
      return parsed.success
        ? { kind: 'ok', data: { items: parsed.data } }
        : { kind: 'unavailable' };
    },
  };
}
