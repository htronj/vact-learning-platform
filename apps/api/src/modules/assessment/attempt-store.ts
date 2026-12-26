import { createClient } from '@supabase/supabase-js';
import {
  ATTEMPT_ERRORS,
  attemptModeSchema,
  attemptStatusSchema,
  resolveAttemptRpcError,
  type AttemptErrorCode,
  type AttemptMode,
  type StartAttemptBody,
  type StartAttemptResponse,
} from '@vact/contracts';
import type { Database } from '@vact/shared';
import { z } from 'zod';
import type { SupabaseBindings } from '../../infrastructure/preview-examples';
import {
  buildAttemptSnapshotOrder,
  type AttemptSnapshotOrderEntry,
} from './attempt-order';

export type AttemptFailure = AttemptErrorCode | 'invalid' | 'unavailable';

export type AttemptResult<T> =
  { ok: true; data: T } | { ok: false; kind: AttemptFailure };

const numericNonNegativeSchema = z
  .union([z.number(), z.string().regex(/^\d+(\.\d+)?$/)])
  .transform(Number)
  .pipe(z.number().finite().min(0));

const shuffleSeedQuestionSchema = z
  .object({
    exam_question_id: z.string().uuid(),
    group_version_id: z.string().uuid().nullable(),
    option_ids: z.array(z.string().uuid()),
  })
  .strict();

const shuffleSeedSectionSchema = z
  .object({
    sort_order: z.number().int().positive(),
    questions: z.array(shuffleSeedQuestionSchema),
  })
  .strict();

const shuffleSeedSchema = z
  .object({
    exam_version_id: z.string().uuid(),
    sections: z.array(shuffleSeedSectionSchema),
  })
  .strict();

const startAttemptRowSchema = z
  .object({
    attempt_id: z.string().uuid(),
    exam_id: z.string().uuid().nullable(),
    exam_version_id: z.string().uuid().nullable(),
    mode: attemptModeSchema,
    status: attemptStatusSchema,
    started_at: z.string().datetime({ offset: true }),
    expires_at: z.string().datetime({ offset: true }).nullable(),
    server_now: z.string().datetime({ offset: true }),
    max_score: numericNonNegativeSchema,
    revision: z.number().int().min(0),
    question_count: z.number().int().min(0),
    is_replay: z.boolean(),
  })
  .strict()
  .transform((row): StartAttemptResponse => ({
    attemptId: row.attempt_id,
    examId: row.exam_id,
    examVersionId: row.exam_version_id,
    mode: row.mode,
    status: row.status,
    startedAt: row.started_at,
    expiresAt: row.expires_at,
    serverNow: row.server_now,
    maxScore: row.max_score,
    revision: row.revision,
    questionCount: row.question_count,
    isReplay: row.is_replay,
  }));

export function isAttemptErrorCode(
  kind: AttemptFailure,
): kind is AttemptErrorCode {
  return Object.prototype.hasOwnProperty.call(ATTEMPT_ERRORS, kind);
}

export async function computeStartPayloadHash(input: {
  examId: string;
  examVersionId?: string | null;
  mode: AttemptMode;
}): Promise<string> {
  const canonical = JSON.stringify({
    examId: input.examId.toLowerCase(),
    examVersionId: input.examVersionId
      ? input.examVersionId.toLowerCase()
      : null,
    mode: input.mode,
  });
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(canonical),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}

export function createAttemptStore(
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
    async startAttempt(
      body: StartAttemptBody,
      idempotencyKey: string | null,
    ): Promise<AttemptResult<StartAttemptResponse>> {
      const startPayloadHash =
        idempotencyKey !== null
          ? await computeStartPayloadHash({
              examId: body.examId,
              examVersionId: body.examVersionId ?? null,
              mode: body.mode,
            })
          : null;

      let snapshotOrder: AttemptSnapshotOrderEntry[] | null = null;
      const seedResult = await client.rpc('get_attempt_shuffle_seed', {
        p_exam_id: body.examId,
        ...(body.examVersionId
          ? { p_exam_version_id: body.examVersionId }
          : {}),
      });

      if (!seedResult.error) {
        const parsedSeed = shuffleSeedSchema.safeParse(seedResult.data);
        if (!parsedSeed.success) {
          if (idempotencyKey === null) {
            return { ok: false, kind: 'unavailable' };
          }
        } else {
          snapshotOrder = buildAttemptSnapshotOrder(
            parsedSeed.data.sections.map((section) => ({
              sortOrder: section.sort_order,
              questions: section.questions.map((question) => ({
                examQuestionId: question.exam_question_id,
                groupVersionId: question.group_version_id,
                optionIds: question.option_ids,
              })),
            })),
          );
        }
      } else {
        const seedFailure = resolveAttemptRpcError(seedResult.error);
        if (seedFailure === 'invalid') {
          return { ok: false, kind: 'invalid' };
        }
        if (seedFailure === 'unavailable' && idempotencyKey === null) {
          return { ok: false, kind: 'unavailable' };
        }
        // For P0002 / 42501 (and unavailable when an Idempotency-Key is sent),
        // delegate directly to start_attempt so it remains the single source
        // of truth for 403/404 anti-enumeration and idempotent replay (200/409).
      }

      const { data, error } = await client.rpc('start_attempt', {
        p_exam_id: body.examId,
        p_mode: body.mode,
        ...(body.examVersionId
          ? { p_exam_version_id: body.examVersionId }
          : {}),
        ...(snapshotOrder !== null ? { p_snapshot_order: snapshotOrder } : {}),
        ...(idempotencyKey !== null && startPayloadHash !== null
          ? {
              p_start_key: idempotencyKey,
              p_start_payload_hash: startPayloadHash,
            }
          : {}),
      });

      if (error) {
        return { ok: false, kind: resolveAttemptRpcError(error) };
      }

      const row = Array.isArray(data) ? data[0] : data;
      const parsed = startAttemptRowSchema.safeParse(row);
      if (!parsed.success) {
        return { ok: false, kind: 'unavailable' };
      }
      return { ok: true, data: parsed.data };
    },
  };
}
