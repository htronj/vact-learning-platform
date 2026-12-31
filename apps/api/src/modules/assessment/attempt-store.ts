import { createClient } from '@supabase/supabase-js';
import {
  ATTEMPT_ERRORS,
  attemptModeSchema,
  attemptStatusSchema,
  resolveAttemptRpcError,
  type AttemptErrorCode,
  type AttemptMode,
  type AttemptReviewQuestion,
  type AttemptReviewResponse,
  type ListAttemptsQuery,
  type ListAttemptsResponse,
  type SaveAttemptAnswerItem,
  type SaveAttemptAnswersBody,
  type SaveAttemptAnswersResponse,
  type StartAttemptBody,
  type StartAttemptResponse,
  type StudentAttemptPayload,
  type SubmitAttemptResponse,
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

const numericPositiveSchema = z
  .union([z.number(), z.string().regex(/^\d+(\.\d+)?$/)])
  .transform(Number)
  .pipe(z.number().finite().positive());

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

const studentAttemptOptionRowSchema = z
  .object({
    id: z.string().uuid(),
    content: z.string(),
  })
  .strict();

const studentAttemptQuestionRowSchema = z
  .object({
    attempt_question_id: z.string().uuid(),
    sort_order: z.number().int().positive(),
    points: numericPositiveSchema,
    subject_code: z.string().min(1),
    subject_name: z.string().min(1),
    content: z.string(),
    difficulty: z.string().nullable(),
    estimated_seconds: z.number().int().positive().nullable(),
    group_version_id: z.string().uuid().nullable(),
    group_title: z.string().nullable(),
    group_content: z.string().nullable(),
    options: z.array(studentAttemptOptionRowSchema),
    selected_option_id: z.string().uuid().nullable(),
    is_marked: z.boolean(),
    time_spent_seconds: z.number().int().min(0),
    answered_at: z.string().datetime({ offset: true }).nullable(),
  })
  .strict();

const studentAttemptPayloadRowSchema = z
  .object({
    attempt_id: z.string().uuid(),
    exam_id: z.string().uuid().nullable(),
    exam_title: z.string().nullable(),
    exam_version_id: z.string().uuid().nullable(),
    mode: attemptModeSchema,
    status: attemptStatusSchema,
    started_at: z.string().datetime({ offset: true }),
    expires_at: z.string().datetime({ offset: true }).nullable(),
    server_now: z.string().datetime({ offset: true }),
    max_score: numericNonNegativeSchema,
    revision: z.number().int().min(0),
    question_count: z.number().int().min(0),
    questions: z.array(studentAttemptQuestionRowSchema),
  })
  .strict()
  .transform((row): StudentAttemptPayload => ({
    attemptId: row.attempt_id,
    examId: row.exam_id,
    examTitle: row.exam_title,
    examVersionId: row.exam_version_id,
    mode: row.mode,
    status: row.status,
    startedAt: row.started_at,
    expiresAt: row.expires_at,
    serverNow: row.server_now,
    maxScore: row.max_score,
    revision: row.revision,
    questionCount: row.question_count,
    questions: row.questions.map((question) => ({
      attemptQuestionId: question.attempt_question_id,
      sortOrder: question.sort_order,
      points: question.points,
      subjectCode: question.subject_code,
      subjectName: question.subject_name,
      content: question.content,
      difficulty: question.difficulty,
      estimatedSeconds: question.estimated_seconds,
      groupVersionId: question.group_version_id,
      groupTitle: question.group_title,
      groupContent: question.group_content,
      options: question.options.map((option) => ({
        id: option.id,
        content: option.content,
      })),
      selectedOptionId: question.selected_option_id,
      isMarked: question.is_marked,
      timeSpentSeconds: question.time_spent_seconds,
      answeredAt: question.answered_at,
    })),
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

export async function computeSavePayloadHash(input: {
  expectedRevision: number;
  items: readonly SaveAttemptAnswerItem[];
}): Promise<string> {
  const normalizedItems = [...input.items]
    .map((item) => ({
      attemptQuestionId: item.attemptQuestionId.toLowerCase(),
      selectedOptionId: item.selectedOptionId
        ? item.selectedOptionId.toLowerCase()
        : null,
      isMarked: item.isMarked,
      timeSpentSeconds: item.timeSpentSeconds ?? null,
    }))
    .sort((a, b) =>
      a.attemptQuestionId < b.attemptQuestionId
        ? -1
        : a.attemptQuestionId > b.attemptQuestionId
          ? 1
          : 0,
    );

  const canonical = JSON.stringify({
    expectedRevision: input.expectedRevision,
    items: normalizedItems,
  });
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(canonical),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}

export async function computeSubmitPayloadHash(
  attemptId: string,
): Promise<string> {
  const canonical = JSON.stringify({
    attemptId: attemptId.toLowerCase(),
    operation: 'SUBMIT',
  });
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(canonical),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}

const saveAttemptAnswersRowSchema = z
  .object({
    outcome: z.enum(['SAVED', 'EXPIRED']),
    attempt_id: z.string().uuid(),
    status: attemptStatusSchema,
    revision: z.number().int().min(0),
    server_now: z.string().datetime({ offset: true }),
    saved_count: z.number().int().min(0),
    is_replay: z.boolean(),
  })
  .strict();

const submitAttemptRowSchema = z
  .object({
    attempt_id: z.string().uuid(),
    status: attemptStatusSchema,
    raw_score: numericNonNegativeSchema.nullable(),
    max_score: numericNonNegativeSchema,
    correct_count: z.number().int().min(0).nullable(),
    wrong_count: z.number().int().min(0).nullable(),
    blank_count: z.number().int().min(0).nullable(),
    submitted_at: z.string().datetime({ offset: true }),
    finalized_at: z.string().datetime({ offset: true }),
    server_now: z.string().datetime({ offset: true }),
    revision: z.number().int().min(0),
    is_replay: z.boolean(),
  })
  .strict()
  .superRefine((row, ctx) => {
    const nullFlags = [
      row.raw_score === null,
      row.correct_count === null,
      row.wrong_count === null,
      row.blank_count === null,
    ];
    if (nullFlags.some(Boolean) && !nullFlags.every(Boolean)) {
      ctx.addIssue({
        code: 'custom',
        message:
          'raw_score, correct_count, wrong_count, and blank_count must all be null or all be non-null',
      });
    }
  })
  .transform((row): SubmitAttemptResponse => ({
    attemptId: row.attempt_id,
    status: row.status,
    rawScore: row.raw_score,
    maxScore: row.max_score,
    correctCount: row.correct_count,
    wrongCount: row.wrong_count,
    blankCount: row.blank_count,
    submittedAt: row.submitted_at,
    finalizedAt: row.finalized_at,
    serverNow: row.server_now,
    revision: row.revision,
    isReplay: row.is_replay,
  }));

const attemptHistoryItemRowSchema = z
  .object({
    attempt_id: z.string().uuid(),
    exam_id: z.string().uuid().nullable(),
    exam_title: z.string().nullable(),
    exam_version_id: z.string().uuid().nullable(),
    mode: attemptModeSchema,
    status: attemptStatusSchema,
    started_at: z.string().datetime({ offset: true }),
    expires_at: z.string().datetime({ offset: true }).nullable(),
    submitted_at: z.string().datetime({ offset: true }).nullable(),
    finalized_at: z.string().datetime({ offset: true }).nullable(),
    question_count: z.number().int().min(0),
    raw_score: numericNonNegativeSchema.nullable(),
    max_score: numericNonNegativeSchema,
    correct_count: z.number().int().min(0).nullable(),
    wrong_count: z.number().int().min(0).nullable(),
    blank_count: z.number().int().min(0).nullable(),
    revision: z.number().int().min(0),
  })
  .strict();

const listAttemptsRowSchema = z
  .object({
    items: z.array(attemptHistoryItemRowSchema),
    total: z.number().int().min(0),
    limit: z.number().int().min(1).max(50),
    offset: z.number().int().min(0),
  })
  .strict()
  .transform((row): ListAttemptsResponse => ({
    items: row.items.map((item) => ({
      attemptId: item.attempt_id,
      examId: item.exam_id,
      examTitle: item.exam_title,
      examVersionId: item.exam_version_id,
      mode: item.mode,
      status: item.status,
      startedAt: item.started_at,
      expiresAt: item.expires_at,
      submittedAt: item.submitted_at,
      finalizedAt: item.finalized_at,
      questionCount: item.question_count,
      rawScore: item.raw_score,
      maxScore: item.max_score,
      correctCount: item.correct_count,
      wrongCount: item.wrong_count,
      blankCount: item.blank_count,
      revision: item.revision,
    })),
    total: row.total,
    limit: row.limit,
    offset: row.offset,
  }));

const attemptReviewQuestionRowSchema = z
  .object({
    attempt_question_id: z.string().uuid(),
    sort_order: z.number().int().positive(),
    points: numericPositiveSchema,
    subject_code: z.string().min(1),
    subject_name: z.string().min(1),
    content: z.string(),
    difficulty: z.string().nullable(),
    estimated_seconds: z.number().int().positive().nullable(),
    group_version_id: z.string().uuid().nullable(),
    group_title: z.string().nullable(),
    group_content: z.string().nullable(),
    options: z.array(studentAttemptOptionRowSchema),
    selected_option_id: z.string().uuid().nullable(),
    is_marked: z.boolean(),
    time_spent_seconds: z.number().int().min(0),
    answered_at: z.string().datetime({ offset: true }).nullable(),
    correct_option_id: z.string().uuid().optional(),
    is_correct: z.boolean().optional(),
    awarded_points: numericNonNegativeSchema.optional(),
    explanation: z.string().nullable().optional(),
    hint: z.string().nullable().optional(),
  })
  .strict();

const attemptReviewRowSchema = z
  .object({
    attempt_id: z.string().uuid(),
    exam_id: z.string().uuid().nullable(),
    exam_title: z.string().nullable(),
    exam_version_id: z.string().uuid().nullable(),
    mode: attemptModeSchema,
    status: z.enum(['EXPIRED', 'GRADED']),
    started_at: z.string().datetime({ offset: true }),
    expires_at: z.string().datetime({ offset: true }).nullable(),
    submitted_at: z.string().datetime({ offset: true }).nullable(),
    finalized_at: z.string().datetime({ offset: true }),
    server_now: z.string().datetime({ offset: true }),
    max_score: numericNonNegativeSchema,
    question_count: z.number().int().min(0),
    score_released: z.boolean(),
    feedback_released: z.boolean(),
    score_release_at: z.string().datetime({ offset: true }).nullable(),
    feedback_release_at: z.string().datetime({ offset: true }).nullable(),
    revision: z.number().int().min(0),
    raw_score: numericNonNegativeSchema.optional(),
    correct_count: z.number().int().min(0).optional(),
    wrong_count: z.number().int().min(0).optional(),
    blank_count: z.number().int().min(0).optional(),
    questions: z.array(attemptReviewQuestionRowSchema),
  })
  .strict()
  .superRefine((row, ctx) => {
    const scoreKeys = [
      'raw_score',
      'correct_count',
      'wrong_count',
      'blank_count',
    ] as const;
    for (const key of scoreKeys) {
      const present = Object.prototype.hasOwnProperty.call(row, key);
      if (row.score_released && (!present || row[key] === undefined)) {
        ctx.addIssue({
          code: 'custom',
          message: `Missing released score field: ${key}`,
        });
      }
      if (!row.score_released && present) {
        ctx.addIssue({
          code: 'custom',
          message: `Unexpected unreleased score field: ${key}`,
        });
      }
    }

    if (row.feedback_released && !row.score_released) {
      ctx.addIssue({
        code: 'custom',
        message: 'feedback_released cannot be true before score_released',
      });
    }

    const feedbackKeys = [
      'correct_option_id',
      'is_correct',
      'awarded_points',
      'explanation',
      'hint',
    ] as const;
    for (const q of row.questions) {
      for (const key of feedbackKeys) {
        const present = Object.prototype.hasOwnProperty.call(q, key);
        if (row.feedback_released && (!present || q[key] === undefined)) {
          ctx.addIssue({
            code: 'custom',
            message: `Missing released feedback field: ${key}`,
          });
        }
        if (!row.feedback_released && present) {
          ctx.addIssue({
            code: 'custom',
            message: `Unexpected unreleased feedback field: ${key}`,
          });
        }
      }
    }
  })
  .transform((row): AttemptReviewResponse => {
    const base: AttemptReviewResponse = {
      attemptId: row.attempt_id,
      examId: row.exam_id,
      examTitle: row.exam_title,
      examVersionId: row.exam_version_id,
      mode: row.mode,
      status: row.status,
      startedAt: row.started_at,
      expiresAt: row.expires_at,
      submittedAt: row.submitted_at,
      finalizedAt: row.finalized_at,
      serverNow: row.server_now,
      maxScore: row.max_score,
      questionCount: row.question_count,
      scoreReleased: row.score_released,
      feedbackReleased: row.feedback_released,
      scoreReleaseAt: row.score_release_at,
      feedbackReleaseAt: row.feedback_release_at,
      revision: row.revision,
      questions: row.questions.map((question): AttemptReviewQuestion => {
        const qBase: AttemptReviewQuestion = {
          attemptQuestionId: question.attempt_question_id,
          sortOrder: question.sort_order,
          points: question.points,
          subjectCode: question.subject_code,
          subjectName: question.subject_name,
          content: question.content,
          difficulty: question.difficulty,
          estimatedSeconds: question.estimated_seconds,
          groupVersionId: question.group_version_id,
          groupTitle: question.group_title,
          groupContent: question.group_content,
          options: question.options.map((option) => ({
            id: option.id,
            content: option.content,
          })),
          selectedOptionId: question.selected_option_id,
          isMarked: question.is_marked,
          timeSpentSeconds: question.time_spent_seconds,
          answeredAt: question.answered_at,
        };
        if (row.feedback_released) {
          qBase.correctOptionId = question.correct_option_id;
          qBase.isCorrect = question.is_correct;
          qBase.awardedPoints = question.awarded_points;
          qBase.explanation = question.explanation;
          qBase.hint = question.hint;
        }
        return qBase;
      }),
    };

    if (row.score_released) {
      base.rawScore = row.raw_score;
      base.correctCount = row.correct_count;
      base.wrongCount = row.wrong_count;
      base.blankCount = row.blank_count;
    }

    return base;
  });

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

    async getAttemptPayload(
      attemptId: string,
    ): Promise<AttemptResult<StudentAttemptPayload>> {
      const { data, error } = await client.rpc('get_attempt_payload', {
        p_attempt_id: attemptId,
      });

      if (error) {
        return { ok: false, kind: resolveAttemptRpcError(error) };
      }

      const parsed = studentAttemptPayloadRowSchema.safeParse(data);
      if (!parsed.success) {
        return { ok: false, kind: 'unavailable' };
      }
      return { ok: true, data: parsed.data };
    },

    async saveAttemptAnswers(
      attemptId: string,
      body: SaveAttemptAnswersBody,
    ): Promise<AttemptResult<SaveAttemptAnswersResponse>> {
      const payloadHash = await computeSavePayloadHash({
        expectedRevision: body.expectedRevision,
        items: body.items,
      });
      const rpcItems = body.items.map((item) => ({
        attempt_question_id: item.attemptQuestionId,
        selected_option_id: item.selectedOptionId,
        is_marked: item.isMarked,
        ...(item.timeSpentSeconds !== undefined
          ? { time_spent_seconds: item.timeSpentSeconds }
          : {}),
      }));

      const { data, error } = await client.rpc('save_attempt_answers', {
        p_attempt_id: attemptId,
        p_expected_revision: body.expectedRevision,
        p_items: rpcItems,
        p_mutation_id: body.mutationId,
        p_payload_hash: payloadHash,
      });

      if (error) {
        return { ok: false, kind: resolveAttemptRpcError(error) };
      }

      const row = Array.isArray(data) ? data[0] : data;
      const parsed = saveAttemptAnswersRowSchema.safeParse(row);
      if (!parsed.success) {
        return { ok: false, kind: 'unavailable' };
      }

      if (parsed.data.outcome === 'EXPIRED') {
        // The RPC already committed EXPIRED status without writing late answers.
        return { ok: false, kind: 'ATTEMPT_EXPIRED' };
      }

      return {
        ok: true,
        data: {
          attemptId: parsed.data.attempt_id,
          status: parsed.data.status,
          revision: parsed.data.revision,
          serverNow: parsed.data.server_now,
          savedCount: parsed.data.saved_count,
          isReplay: parsed.data.is_replay,
        },
      };
    },

    async submitAttempt(
      attemptId: string,
      idempotencyKey: string | null,
    ): Promise<AttemptResult<SubmitAttemptResponse>> {
      const payloadHash =
        idempotencyKey !== null
          ? await computeSubmitPayloadHash(attemptId)
          : undefined;

      const { data, error } = await client.rpc('submit_attempt', {
        p_attempt_id: attemptId,
        ...(idempotencyKey !== null
          ? {
              p_mutation_id: idempotencyKey,
              p_payload_hash: payloadHash,
            }
          : {}),
      });

      if (error) {
        const normalized = (error.message ?? '').trim().toLowerCase();
        if (
          error.code === '55000' &&
          (normalized === 'attempt has no questions' ||
            normalized === 'question answer key missing' ||
            normalized === 'invalid selected option')
        ) {
          return { ok: false, kind: 'unavailable' };
        }
        return { ok: false, kind: resolveAttemptRpcError(error) };
      }

      const row = Array.isArray(data) ? data[0] : data;
      const parsed = submitAttemptRowSchema.safeParse(row);
      if (!parsed.success) {
        return { ok: false, kind: 'unavailable' };
      }
      return { ok: true, data: parsed.data };
    },

    async listMyAttempts(
      query: ListAttemptsQuery,
    ): Promise<AttemptResult<ListAttemptsResponse>> {
      const { data, error } = await client.rpc('list_my_attempts', {
        p_limit: query.limit,
        p_offset: query.offset,
        ...(query.status ? { p_status: query.status } : {}),
        ...(query.mode ? { p_mode: query.mode } : {}),
      });

      if (error) {
        return { ok: false, kind: resolveAttemptRpcError(error) };
      }

      const parsed = listAttemptsRowSchema.safeParse(data);
      if (!parsed.success) {
        return { ok: false, kind: 'unavailable' };
      }
      return { ok: true, data: parsed.data };
    },

    async getAttemptReview(
      attemptId: string,
    ): Promise<AttemptResult<AttemptReviewResponse>> {
      const { data, error } = await client.rpc('get_attempt_review', {
        p_attempt_id: attemptId,
      });

      if (error) {
        return { ok: false, kind: resolveAttemptRpcError(error) };
      }

      const parsed = attemptReviewRowSchema.safeParse(data);
      if (!parsed.success) {
        return { ok: false, kind: 'unavailable' };
      }
      return { ok: true, data: parsed.data };
    },
  };
}
