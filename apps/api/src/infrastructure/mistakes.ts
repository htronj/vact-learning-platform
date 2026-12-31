import { createClient } from '@supabase/supabase-js';
import {
  listMistakesResponseSchema,
  mistakeDetailResponseSchema,
  questionDifficultySchema,
  setMistakeReasonResponseSchema,
  startMistakeReviewResponseSchema,
  type ListMistakesQuery,
  type ListMistakesResponse,
  type MistakeDetailResponse,
  type QuestionDifficulty,
  type SetMistakeReasonResponse,
  type SimilarQuestion,
  type StartMistakeReviewResponse,
} from '@vact/contracts';
import type { Database } from '@vact/shared';
import {
  selectAdaptiveQuestions,
  type AdaptiveQuestionCandidate,
} from '@vact/shared/adaptive-practice';
import { z } from 'zod';
import type { SupabaseBindings } from './preview-examples';

const SIMILAR_QUESTIONS_LIMIT = 5;

const numericNullableSchema = z
  .union([z.number(), z.string()])
  .transform((v, ctx) => {
    if (typeof v === 'string' && v.trim() === '') {
      ctx.addIssue({ code: 'custom', message: 'Expected finite number' });
      return z.NEVER;
    }
    const num = typeof v === 'number' ? v : Number(v);
    if (!Number.isFinite(num)) {
      ctx.addIssue({ code: 'custom', message: 'Expected finite number' });
      return z.NEVER;
    }
    return num;
  });

const rpcMistakeListItemSchema = z
  .object({
    question_id: z.string().uuid(),
    question_version_id: z.string().uuid(),
    version_no: z.number().int().positive(),
    content_excerpt: z.string(),
    difficulty: questionDifficultySchema.nullable(),
    subject_id: z.string().uuid(),
    subject_code: z.string().min(1),
    subject_name: z.string().min(1),
    topic_id: z.string().uuid().nullable(),
    topic_name: z.string().nullable(),
    wrong_count: z.number().int().positive(),
    last_wrong_at: z.string().datetime({ offset: true }),
    resolved_at: z.string().datetime({ offset: true }).nullable(),
    mistake_reason: z.string().nullable(),
    next_review_at: z.string().datetime({ offset: true }).nullable(),
    interval_days: z.number().int().positive().nullable(),
    repetition_count: z.number().int().nonnegative().nullable(),
    is_due: z.boolean(),
  })
  .strict();

const rpcListMistakesSchema = z
  .object({
    items: z.array(rpcMistakeListItemSchema),
    total: z.number().int().nonnegative(),
    limit: z.number().int().min(1).max(50),
    offset: z.number().int().nonnegative(),
    server_now: z.string().datetime({ offset: true }),
  })
  .strict();

const rpcSimilarCandidateSchema = z
  .object({
    question_id: z.string().uuid(),
    question_version_id: z.string().uuid(),
    content_excerpt: z.string(),
    difficulty: questionDifficultySchema.nullable(),
    subject_code: z.string().min(1),
    topic_id: z.string().uuid(),
    topic_name: z.string().min(1),
    has_attempted: z.boolean(),
    ever_wrong: z.boolean(),
    recent_repeat_count: z.number().int().nonnegative(),
  })
  .strict();

const rpcMistakeDetailSchema = z
  .object({
    question_id: z.string().uuid(),
    question_version_id: z.string().uuid(),
    version_no: z.number().int().positive(),
    attempt_id: z.string().uuid(),
    attempt_question_id: z.string().uuid(),
    subject_id: z.string().uuid(),
    subject_code: z.string().min(1),
    subject_name: z.string().min(1),
    topic_id: z.string().uuid().nullable(),
    topic_name: z.string().nullable(),
    difficulty: questionDifficultySchema.nullable(),
    content: z.string(),
    group_title: z.string().nullable(),
    group_content: z.string().nullable(),
    options: z.array(
      z
        .object({
          id: z.string().uuid(),
          content: z.string(),
          sort_order: z.number().int(),
        })
        .strict(),
    ),
    selected_option_id: z.string().uuid().nullable(),
    wrong_count: z.number().int().positive(),
    last_wrong_at: z.string().datetime({ offset: true }),
    resolved_at: z.string().datetime({ offset: true }).nullable(),
    mistake_reason: z.string().nullable(),
    next_review_at: z.string().datetime({ offset: true }).nullable(),
    interval_days: z.number().int().positive().nullable(),
    repetition_count: z.number().int().nonnegative().nullable(),
    feedback_released: z.boolean(),
    feedback_release_at: z.string().datetime({ offset: true }).nullable(),
    correct_option_id: z.string().uuid().nullable().optional(),
    explanation: z.string().nullable().optional(),
    hint: z.string().nullable().optional(),
    topic_mastery_score: numericNullableSchema.nullable(),
    similar_candidates: z.array(rpcSimilarCandidateSchema),
    server_now: z.string().datetime({ offset: true }),
  })
  .strict();

const rpcSetReasonSchema = z
  .object({
    question_id: z.string().uuid(),
    mistake_reason: z.string().nullable(),
  })
  .strict();

const rpcStartMistakeReviewSchema = z
  .object({
    attempt_id: z.string().uuid(),
    mode: z.literal('MISTAKE_REVIEW'),
    status: z.enum(['IN_PROGRESS', 'SUBMITTED', 'EXPIRED', 'GRADED']),
    exam_version_id: z.null(),
    question_count: z.number().int().min(1).max(50),
    max_score: numericNullableSchema,
    server_now: z.string().datetime({ offset: true }),
    is_replay: z.boolean(),
  })
  .strict();

export interface SimilarCandidateInput {
  readonly questionId: string;
  readonly questionVersionId: string;
  readonly contentExcerpt: string;
  readonly difficulty: QuestionDifficulty | null;
  readonly subjectCode: string;
  readonly topicId: string;
  readonly topicName: string;
  readonly hasAttempted: boolean;
  readonly everWrong: boolean;
  readonly recentRepeatCount: number;
  readonly status?: 'draft' | 'published' | 'archived';
  readonly authorized?: boolean;
}

/**
 * Selects similar practice questions for a missed item (T053.4) using the
 * deterministic T048 adaptive selector. Guarantees the original `questionId`,
 * unpublished items, and unauthorized items are never returned.
 */
export function selectSimilarQuestions(input: {
  readonly originalQuestionId: string;
  readonly topicId: string | null;
  readonly difficulty: QuestionDifficulty | null;
  readonly topicMasteryScore: number | null;
  readonly candidates: readonly SimilarCandidateInput[];
  readonly maxCount?: number;
}): {
  readonly similarQuestions: SimilarQuestion[];
  readonly similarNotice: string | null;
} {
  const maxCount = input.maxCount ?? SIMILAR_QUESTIONS_LIMIT;
  if (!input.topicId || maxCount <= 0 || input.candidates.length === 0) {
    return { similarQuestions: [], similarNotice: null };
  }

  const byId = new Map<string, SimilarCandidateInput>();
  const eligible: AdaptiveQuestionCandidate[] = [];

  for (const c of input.candidates) {
    if (c.questionId === input.originalQuestionId) continue;
    if (byId.has(c.questionId)) continue;
    byId.set(c.questionId, c);
    eligible.push({
      questionId: c.questionId,
      questionVersionId: c.questionVersionId,
      // Nullable DB difficulty maps to 'medium' only for T048 bucketing; response preserves null.
      difficulty: c.difficulty ?? 'medium',
      status: c.status ?? 'published',
      authorized: c.authorized ?? true,
      topicIds: [c.topicId],
      hasAttempted: c.hasAttempted,
      everWrong: c.everWrong,
      recentRepeatCount: c.recentRepeatCount,
    });
  }

  if (eligible.length === 0) {
    return { similarQuestions: [], similarNotice: null };
  }

  const mastery =
    input.topicMasteryScore !== null &&
    Number.isFinite(input.topicMasteryScore) &&
    input.topicMasteryScore >= 0 &&
    input.topicMasteryScore <= 100
      ? input.topicMasteryScore
      : null;

  const targetDiff = input.difficulty;
  const eligiblePublished = eligible.filter(
    (c) => c.authorized && c.status === 'published',
  );
  const sameDifficulty = targetDiff
    ? eligiblePublished.filter((c) => {
        const meta = byId.get(c.questionId)!;
        return meta.difficulty === targetDiff;
      })
    : [];
  const sameIds = new Set(sameDifficulty.map((c) => c.questionId));

  // Prefer adjacent difficulty tiers before distant ones when topping up.
  const adjacentOrder: readonly QuestionDifficulty[] =
    targetDiff === null
      ? ['medium', 'easy', 'hard']
      : targetDiff === 'easy'
        ? ['medium', 'hard']
        : targetDiff === 'hard'
          ? ['medium', 'easy']
          : ['easy', 'hard'];

  const picked: AdaptiveQuestionCandidate[] = [];
  const pickedIds = new Set<string>();
  let notice: string | null = null;

  if (sameDifficulty.length > 0) {
    const primary = selectAdaptiveQuestions({
      masteryScore: mastery,
      count: maxCount,
      targetTopicIds: [input.topicId],
      candidates: sameDifficulty,
    });
    for (const q of primary.selected) {
      if (
        q.questionId !== input.originalQuestionId &&
        !pickedIds.has(q.questionId)
      ) {
        picked.push(q);
        pickedIds.add(q.questionId);
      }
    }
    notice = primary.notice;
  }

  if (picked.length < maxCount) {
    for (const bucketDiff of adjacentOrder) {
      if (picked.length >= maxCount) break;
      const bucket = eligible.filter(
        (c) =>
          !sameIds.has(c.questionId) &&
          !pickedIds.has(c.questionId) &&
          c.difficulty === bucketDiff,
      );
      if (bucket.length === 0) continue;
      const secondary = selectAdaptiveQuestions({
        masteryScore: mastery,
        count: maxCount - picked.length,
        targetTopicIds: [input.topicId],
        candidates: bucket,
      });
      for (const q of secondary.selected) {
        if (
          q.questionId !== input.originalQuestionId &&
          !pickedIds.has(q.questionId)
        ) {
          picked.push(q);
          pickedIds.add(q.questionId);
        }
      }
    }

    if (picked.length < maxCount) {
      const leftover = eligiblePublished.filter(
        (c) => !sameIds.has(c.questionId) && !pickedIds.has(c.questionId),
      );
      if (leftover.length > 0) {
        const finalFill = selectAdaptiveQuestions({
          masteryScore: mastery,
          count: maxCount - picked.length,
          targetTopicIds: [input.topicId],
          candidates: leftover,
        });
        for (const q of finalFill.selected) {
          if (
            q.questionId !== input.originalQuestionId &&
            !pickedIds.has(q.questionId)
          ) {
            picked.push(q);
            pickedIds.add(q.questionId);
          }
        }
      }
    }

    if (picked.length > 0 && sameDifficulty.length < maxCount) {
      notice =
        targetDiff === null
          ? 'Đã gợi ý các câu hỏi đã xuất bản cùng chuyên đề.'
          : sameDifficulty.length === 0
            ? 'Chưa có câu cùng độ khó trong chuyên đề này; đã gợi ý câu gần tương đương.'
            : 'Đã bổ sung thêm câu cùng chuyên đề ở độ khó lân cận.';
    }
  }

  const similarQuestions: SimilarQuestion[] = picked.map((q) => {
    const meta = byId.get(q.questionId)!;
    return {
      questionId: meta.questionId,
      questionVersionId: meta.questionVersionId,
      contentExcerpt: meta.contentExcerpt,
      difficulty: meta.difficulty,
      subjectCode: meta.subjectCode,
      topicId: meta.topicId,
      topicName: meta.topicName,
      hasAttempted: meta.hasAttempted,
      everWrong: meta.everWrong,
    };
  });

  return { similarQuestions, similarNotice: notice };
}

type RpcOutcome<T> =
  | { readonly ok: true; readonly data: T }
  | {
      readonly ok: false;
      readonly kind:
        'invalid' | 'forbidden' | 'not_found' | 'conflict' | 'unavailable';
    };

function createUserClient(env: SupabaseBindings, accessToken: string) {
  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) {
    return null;
  }
  return createClient<Database>(
    env.SUPABASE_URL,
    env.SUPABASE_PUBLISHABLE_KEY,
    {
      accessToken: async () => accessToken,
    },
  ).schema('api');
}

function mapRpcError(error: { code?: string | null }): RpcOutcome<never> {
  if (error.code === '42501') return { ok: false, kind: 'forbidden' };
  if (error.code === '22023') return { ok: false, kind: 'invalid' };
  if (error.code === 'P0002') return { ok: false, kind: 'not_found' };
  if (error.code === '23505') return { ok: false, kind: 'conflict' };
  return { ok: false, kind: 'unavailable' };
}

async function computeReviewPayloadHash(
  questionIds: readonly string[],
): Promise<string> {
  // Canonicalize by lowercasing & deduplicating preserving first-seen order (matches SQL).
  const seen = new Set<string>();
  const canonical: string[] = [];
  for (const id of questionIds) {
    const lower = id.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      canonical.push(lower);
    }
  }
  const bytes = new TextEncoder().encode(
    JSON.stringify({ mode: 'MISTAKE_REVIEW', questionIds: canonical }),
  );
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
}

export async function listMyMistakes(
  env: SupabaseBindings,
  accessToken: string,
  query: ListMistakesQuery,
): Promise<RpcOutcome<ListMistakesResponse>> {
  const client = createUserClient(env, accessToken);
  if (!client) return { ok: false, kind: 'unavailable' };
  const { data, error } = await client.rpc('list_my_mistakes', {
    ...(query.topicId ? { p_topic_id: query.topicId } : {}),
    ...(query.subjectId ? { p_subject_id: query.subjectId } : {}),
    p_status: query.status,
    p_min_wrong_count: query.minWrongCount,
    p_sort: query.sort,
    p_limit: query.limit,
    p_offset: query.offset,
  });

  if (error) return mapRpcError(error);

  const parsed = rpcListMistakesSchema.safeParse(data);
  if (!parsed.success) return { ok: false, kind: 'unavailable' };

  const mapped = listMistakesResponseSchema.safeParse({
    items: parsed.data.items.map((item) => ({
      questionId: item.question_id,
      questionVersionId: item.question_version_id,
      versionNo: item.version_no,
      contentExcerpt: item.content_excerpt,
      difficulty: item.difficulty,
      subjectId: item.subject_id,
      subjectCode: item.subject_code,
      subjectName: item.subject_name,
      topicId: item.topic_id,
      topicName: item.topic_name,
      wrongCount: item.wrong_count,
      lastWrongAt: item.last_wrong_at,
      resolvedAt: item.resolved_at,
      mistakeReason: item.mistake_reason,
      nextReviewAt: item.next_review_at,
      intervalDays: item.interval_days,
      repetitionCount: item.repetition_count,
      isDue: item.is_due,
    })),
    total: parsed.data.total,
    limit: parsed.data.limit,
    offset: parsed.data.offset,
    serverNow: parsed.data.server_now,
  });

  return mapped.success
    ? { ok: true, data: mapped.data }
    : { ok: false, kind: 'unavailable' };
}

export async function getMyMistakeDetail(
  env: SupabaseBindings,
  accessToken: string,
  questionId: string,
): Promise<RpcOutcome<MistakeDetailResponse>> {
  const client = createUserClient(env, accessToken);
  if (!client) return { ok: false, kind: 'unavailable' };
  const { data, error } = await client.rpc('get_my_mistake_detail', {
    p_question_id: questionId,
  });

  if (error) return mapRpcError(error);

  const parsed = rpcMistakeDetailSchema.safeParse(data);
  if (!parsed.success) return { ok: false, kind: 'unavailable' };

  const d = parsed.data;
  const { similarQuestions, similarNotice } = selectSimilarQuestions({
    originalQuestionId: d.question_id,
    topicId: d.topic_id,
    difficulty: d.difficulty,
    topicMasteryScore: d.topic_mastery_score,
    candidates: d.similar_candidates.map((c) => ({
      questionId: c.question_id,
      questionVersionId: c.question_version_id,
      contentExcerpt: c.content_excerpt,
      difficulty: c.difficulty,
      subjectCode: c.subject_code,
      topicId: c.topic_id,
      topicName: c.topic_name,
      hasAttempted: c.has_attempted,
      everWrong: c.ever_wrong,
      recentRepeatCount: c.recent_repeat_count,
    })),
  });

  const basePayload = {
    questionId: d.question_id,
    questionVersionId: d.question_version_id,
    versionNo: d.version_no,
    attemptId: d.attempt_id,
    attemptQuestionId: d.attempt_question_id,
    subjectId: d.subject_id,
    subjectCode: d.subject_code,
    subjectName: d.subject_name,
    topicId: d.topic_id,
    topicName: d.topic_name,
    difficulty: d.difficulty,
    content: d.content,
    groupTitle: d.group_title,
    groupContent: d.group_content,
    options: d.options.map((o) => ({
      id: o.id,
      content: o.content,
      sortOrder: o.sort_order,
    })),
    selectedOptionId: d.selected_option_id,
    wrongCount: d.wrong_count,
    lastWrongAt: d.last_wrong_at,
    resolvedAt: d.resolved_at,
    mistakeReason: d.mistake_reason,
    nextReviewAt: d.next_review_at,
    intervalDays: d.interval_days,
    repetitionCount: d.repetition_count,
    feedbackReleased: d.feedback_released,
    feedbackReleaseAt: d.feedback_release_at,
    similarQuestions,
    similarNotice,
    serverNow: d.server_now,
  };

  // Physically omit answer key, explanation, and hint when feedback is not released.
  const payload = d.feedback_released
    ? {
        ...basePayload,
        correctOptionId: d.correct_option_id ?? null,
        explanation: d.explanation ?? null,
        hint: d.hint ?? null,
      }
    : basePayload;

  const mapped = mistakeDetailResponseSchema.safeParse(payload);
  return mapped.success
    ? { ok: true, data: mapped.data }
    : { ok: false, kind: 'unavailable' };
}

export async function setMyMistakeReason(
  env: SupabaseBindings,
  accessToken: string,
  questionId: string,
  reason: string | null,
): Promise<RpcOutcome<SetMistakeReasonResponse>> {
  const client = createUserClient(env, accessToken);
  if (!client) return { ok: false, kind: 'unavailable' };
  const { data, error } = await client.rpc('set_my_mistake_reason', {
    p_question_id: questionId,
    // Supabase generates non-nullable `string` for SQL `text` params even when SQL accepts NULL to clear.
    p_reason: reason as unknown as string,
  });

  if (error) return mapRpcError(error);

  const parsed = rpcSetReasonSchema.safeParse(data);
  if (!parsed.success) return { ok: false, kind: 'unavailable' };

  const mapped = setMistakeReasonResponseSchema.safeParse({
    questionId: parsed.data.question_id,
    mistakeReason: parsed.data.mistake_reason,
  });

  return mapped.success
    ? { ok: true, data: mapped.data }
    : { ok: false, kind: 'unavailable' };
}

export async function startMistakeReviewAttempt(
  env: SupabaseBindings,
  accessToken: string,
  questionIds: readonly string[],
  idempotencyKey?: string,
): Promise<RpcOutcome<StartMistakeReviewResponse>> {
  const client = createUserClient(env, accessToken);
  if (!client) return { ok: false, kind: 'unavailable' };

  const startKey = idempotencyKey?.trim() || undefined;
  const payloadHash = startKey
    ? await computeReviewPayloadHash(questionIds)
    : undefined;

  const { data, error } = await client.rpc('start_mistake_review_attempt', {
    p_question_ids: [...questionIds],
    ...(startKey && payloadHash
      ? { p_start_key: startKey, p_start_payload_hash: payloadHash }
      : {}),
  });

  if (error) return mapRpcError(error);

  const parsed = rpcStartMistakeReviewSchema.safeParse(data);
  if (!parsed.success) return { ok: false, kind: 'unavailable' };

  const mapped = startMistakeReviewResponseSchema.safeParse({
    attemptId: parsed.data.attempt_id,
    mode: parsed.data.mode,
    status: parsed.data.status,
    examVersionId: parsed.data.exam_version_id,
    questionCount: parsed.data.question_count,
    maxScore: parsed.data.max_score,
    serverNow: parsed.data.server_now,
    isReplay: parsed.data.is_replay,
  });

  return mapped.success
    ? { ok: true, data: mapped.data }
    : { ok: false, kind: 'unavailable' };
}
