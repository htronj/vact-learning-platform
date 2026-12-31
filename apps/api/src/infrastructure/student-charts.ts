import { createClient } from '@supabase/supabase-js';
import {
  analyticsBucketUnitSchema,
  analyticsPeriodSchema,
  attemptModeSchema,
  studentAnalyticsChartsResponseSchema,
  type AnalyticsPeriod,
  type StudentAnalyticsChartsResponse,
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

const rpcAnalyticsChartsSchema = z
  .object({
    period: analyticsPeriodSchema,
    bucket_unit: analyticsBucketUnitSchema,
    range_start: z.string().date().nullable(),
    range_end: z.string().date(),
    score_series: z.array(
      z
        .object({
          attempt_id: z.string().uuid(),
          exam_id: z.string().uuid().nullable(),
          exam_title: z.string().nullable(),
          mode: attemptModeSchema,
          raw_score: numericValueSchema,
          max_score: numericValueSchema,
          recorded_at: z.string().datetime({ offset: true }),
        })
        .strict(),
    ),
    question_series: z.array(
      z
        .object({
          bucket_start: z.string().date(),
          answered_count: z.number().int().nonnegative(),
          correct_count: z.number().int().nonnegative(),
          wrong_count: z.number().int().nonnegative(),
          blank_count: z.number().int().nonnegative(),
        })
        .strict(),
    ),
    server_now: z.string().datetime({ offset: true }),
  })
  .strict();

export type StudentChartsOutcome =
  | { readonly ok: true; readonly data: StudentAnalyticsChartsResponse }
  | { readonly ok: false; readonly kind: 'forbidden' | 'unavailable' };

export async function readStudentAnalyticsCharts(
  env: SupabaseBindings,
  accessToken: string,
  period: AnalyticsPeriod,
): Promise<StudentChartsOutcome> {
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

  const { data, error } = await supabase.rpc('get_student_analytics_charts', {
    p_period: period,
  });
  if (error) {
    if (error.code === '42501') return { ok: false, kind: 'forbidden' };
    return { ok: false, kind: 'unavailable' };
  }

  const parsed = rpcAnalyticsChartsSchema.safeParse(data);
  if (!parsed.success) {
    return { ok: false, kind: 'unavailable' };
  }

  const raw = parsed.data;
  const validated = studentAnalyticsChartsResponseSchema.safeParse({
    period: raw.period,
    bucketUnit: raw.bucket_unit,
    rangeStart: raw.range_start,
    rangeEnd: raw.range_end,
    scoreSeries: raw.score_series.map((item) => ({
      attemptId: item.attempt_id,
      examId: item.exam_id,
      examTitle: item.exam_title,
      mode: item.mode,
      rawScore: item.raw_score,
      maxScore: item.max_score,
      recordedAt: item.recorded_at,
    })),
    questionSeries: raw.question_series.map((item) => ({
      bucketStart: item.bucket_start,
      answeredCount: item.answered_count,
      correctCount: item.correct_count,
      wrongCount: item.wrong_count,
      blankCount: item.blank_count,
    })),
    serverNow: raw.server_now,
  });

  if (!validated.success) {
    return { ok: false, kind: 'unavailable' };
  }

  return { ok: true, data: validated.data };
}
