import { createClient } from '@supabase/supabase-js';
import {
  attemptModeSchema,
  attemptStatusSchema,
  studentDashboardResponseSchema,
  type StudentDashboardResponse,
} from '@vact/contracts';
import type { Database } from '@vact/shared';
import { z } from 'zod';
import type { SupabaseBindings } from './preview-examples';

const numericValueSchema = z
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

const rpcScoreItemSchema = z
  .object({
    attempt_id: z.string().uuid(),
    exam_id: z.string().uuid().nullable(),
    exam_title: z.string().nullable(),
    raw_score: numericValueSchema,
    max_score: numericValueSchema,
    submitted_at: z.string().datetime({ offset: true }).nullable(),
    finalized_at: z.string().datetime({ offset: true }).nullable(),
  })
  .strict();

const rpcStudentDashboardSchema = z
  .object({
    has_data: z.boolean(),
    latest_score: rpcScoreItemSchema.nullable(),
    highest_score: rpcScoreItemSchema.nullable(),
    summary: z
      .object({
        total_practiced_questions: z.number().int().nonnegative(),
        total_correct: z.number().int().nonnegative(),
        total_wrong: z.number().int().nonnegative(),
        total_blank: z.number().int().nonnegative(),
        overall_accuracy: numericValueSchema.nullable(),
        streak_days: z.number().int().nonnegative(),
        total_study_seconds: z.number().int().nonnegative(),
      })
      .strict(),
    settings: z
      .object({
        target_score: numericValueSchema.nullable(),
        exam_date: z.string().date().nullable(),
        daily_study_minutes: z.number().int().nonnegative().nullable(),
      })
      .strict(),
    in_progress_attempt: z
      .object({
        attempt_id: z.string().uuid(),
        exam_id: z.string().uuid().nullable(),
        exam_title: z.string().nullable(),
        mode: attemptModeSchema,
        started_at: z.string().datetime({ offset: true }),
        expires_at: z.string().datetime({ offset: true }).nullable(),
        answered_count: z.number().int().nonnegative(),
        total_questions: z.number().int().nonnegative(),
      })
      .strict()
      .nullable(),
    subjects: z.array(
      z
        .object({
          subject_id: z.string().uuid(),
          code: z.string().min(1),
          name: z.string().min(1),
          total_answered: z.number().int().nonnegative(),
          total_correct: z.number().int().nonnegative(),
          total_wrong: z.number().int().nonnegative(),
          total_blank: z.number().int().nonnegative(),
          accuracy: numericValueSchema.nullable(),
        })
        .strict(),
    ),
    strong_topics: z.array(
      z
        .object({
          topic_id: z.string().uuid(),
          topic_name: z.string().min(1),
          subject_code: z.string().min(1),
          mastery_score: numericValueSchema,
          attempts_count: z.number().int().nonnegative(),
        })
        .strict(),
    ),
    weak_topics: z.array(
      z
        .object({
          topic_id: z.string().uuid(),
          topic_name: z.string().min(1),
          subject_code: z.string().min(1),
          mastery_score: numericValueSchema,
          attempts_count: z.number().int().nonnegative(),
        })
        .strict(),
    ),
    recent_activity: z.array(
      z
        .object({
          attempt_id: z.string().uuid(),
          exam_id: z.string().uuid().nullable(),
          exam_title: z.string().nullable(),
          mode: attemptModeSchema,
          status: attemptStatusSchema,
          started_at: z.string().datetime({ offset: true }),
          submitted_at: z.string().datetime({ offset: true }).nullable(),
          raw_score: numericValueSchema.nullable(),
          max_score: numericValueSchema,
        })
        .strict(),
    ),
    server_now: z.string().datetime({ offset: true }),
  })
  .strict();

export type StudentDashboardOutcome =
  | { readonly ok: true; readonly data: StudentDashboardResponse }
  | { readonly ok: false; readonly kind: 'forbidden' | 'unavailable' };

function mapScoreItem(item: z.infer<typeof rpcScoreItemSchema> | null) {
  if (!item) return null;
  return {
    attemptId: item.attempt_id,
    examId: item.exam_id,
    examTitle: item.exam_title,
    rawScore: item.raw_score,
    maxScore: item.max_score,
    submittedAt: item.submitted_at,
    finalizedAt: item.finalized_at,
  };
}

export async function readStudentDashboard(
  env: SupabaseBindings,
  accessToken: string,
): Promise<StudentDashboardOutcome> {
  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) {
    return { ok: false, kind: 'unavailable' };
  }

  const supabase = createClient<Database, 'api'>(
    env.SUPABASE_URL,
    env.SUPABASE_PUBLISHABLE_KEY,
    {
      db: { schema: 'api' },
      global: { headers: { Authorization: `Bearer ${accessToken}` } },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    },
  );

  const { data, error } = await supabase.rpc('get_student_dashboard');
  if (error) {
    if (error.code === '42501') return { ok: false, kind: 'forbidden' };
    return { ok: false, kind: 'unavailable' };
  }

  const parsed = rpcStudentDashboardSchema.safeParse(data);
  if (!parsed.success) {
    return { ok: false, kind: 'unavailable' };
  }

  const raw = parsed.data;
  const dtoCandidate = {
    hasData: raw.has_data,
    latestScore: mapScoreItem(raw.latest_score),
    highestScore: mapScoreItem(raw.highest_score),
    summary: {
      totalPracticedQuestions: raw.summary.total_practiced_questions,
      totalCorrect: raw.summary.total_correct,
      totalWrong: raw.summary.total_wrong,
      totalBlank: raw.summary.total_blank,
      overallAccuracy: raw.summary.overall_accuracy,
      streakDays: raw.summary.streak_days,
      totalStudySeconds: raw.summary.total_study_seconds,
    },
    settings: {
      targetScore: raw.settings.target_score,
      examDate: raw.settings.exam_date,
      dailyStudyMinutes: raw.settings.daily_study_minutes,
    },
    inProgressAttempt: raw.in_progress_attempt
      ? {
          attemptId: raw.in_progress_attempt.attempt_id,
          examId: raw.in_progress_attempt.exam_id,
          examTitle: raw.in_progress_attempt.exam_title,
          mode: raw.in_progress_attempt.mode,
          startedAt: raw.in_progress_attempt.started_at,
          expiresAt: raw.in_progress_attempt.expires_at,
          answeredCount: raw.in_progress_attempt.answered_count,
          totalQuestions: raw.in_progress_attempt.total_questions,
        }
      : null,
    subjects: raw.subjects.map((subject) => ({
      subjectId: subject.subject_id,
      code: subject.code,
      name: subject.name,
      totalAnswered: subject.total_answered,
      totalCorrect: subject.total_correct,
      totalWrong: subject.total_wrong,
      totalBlank: subject.total_blank,
      accuracy: subject.accuracy,
    })),
    strongTopics: raw.strong_topics.map((topic) => ({
      topicId: topic.topic_id,
      topicName: topic.topic_name,
      subjectCode: topic.subject_code,
      masteryScore: topic.mastery_score,
      attemptsCount: topic.attempts_count,
    })),
    weakTopics: raw.weak_topics.map((topic) => ({
      topicId: topic.topic_id,
      topicName: topic.topic_name,
      subjectCode: topic.subject_code,
      masteryScore: topic.mastery_score,
      attemptsCount: topic.attempts_count,
    })),
    recentActivity: raw.recent_activity.map((item) => ({
      attemptId: item.attempt_id,
      examId: item.exam_id,
      examTitle: item.exam_title,
      mode: item.mode,
      status: item.status,
      startedAt: item.started_at,
      submittedAt: item.submitted_at,
      rawScore: item.raw_score,
      maxScore: item.max_score,
    })),
    serverNow: raw.server_now,
  };

  const validated = studentDashboardResponseSchema.safeParse(dtoCandidate);
  if (!validated.success) {
    return { ok: false, kind: 'unavailable' };
  }

  return { ok: true, data: validated.data };
}
