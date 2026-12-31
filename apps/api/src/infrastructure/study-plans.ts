import { createClient } from '@supabase/supabase-js';
import {
  patchStudyPlanItemResponseSchema,
  recommendationTypeSchema,
  studentStudyPlanResponseSchema,
  studyPlanItemStatusSchema,
  studyPlanStatusSchema,
  studyPlanTaskTypeSchema,
  type PatchStudyPlanItemBody,
  type PatchStudyPlanItemResponse,
  type StudentStudyPlanResponse,
} from '@vact/contracts';
import type { Database } from '@vact/shared';
import {
  generateSevenDayStudyPlan,
  localDateForTimezone,
  resolveStudyTimeZone,
} from '@vact/shared/study-plan';
import { z } from 'zod';
import type { SupabaseBindings } from './preview-examples';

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

const rpcStudyPlanSchema = z
  .object({
    plan: z
      .object({
        id: z.string().uuid(),
        title: z.string().min(1),
        start_date: z.string().date(),
        end_date: z.string().date(),
        status: studyPlanStatusSchema,
        algorithm_version: z.string().min(1),
        generated_at: z.string().datetime({ offset: true }),
        items: z.array(
          z
            .object({
              id: z.string().uuid(),
              topic_id: z.string().uuid(),
              topic_name: z.string().min(1),
              subject_code: z.string().min(1),
              lesson_id: z.string().uuid().nullable(),
              lesson_title: z.string().nullable(),
              task_type: studyPlanTaskTypeSchema,
              scheduled_date: z.string().date(),
              target_questions: z.number().int().nonnegative(),
              reason: z.string().min(1),
              status: studyPlanItemStatusSchema,
            })
            .strict(),
        ),
      })
      .strict()
      .nullable(),
    recommendations: z.array(
      z
        .object({
          id: z.string().uuid(),
          topic_id: z.string().uuid(),
          topic_name: z.string().min(1),
          subject_code: z.string().min(1),
          recommendation_type: recommendationTypeSchema,
          priority_score: numericNullableSchema.nullable(),
          reason: z.string().min(1),
          status: z.enum(['active', 'accepted', 'dismissed', 'completed']),
          algorithm_version: z.string().min(1),
          created_at: z.string().datetime({ offset: true }),
        })
        .strict(),
    ),
    settings: z
      .object({
        target_score: numericNullableSchema.nullable(),
        exam_date: z.string().date().nullable(),
        daily_study_minutes: z.number().int().nonnegative().nullable(),
        time_zone: z.string().min(1).default('Asia/Ho_Chi_Minh'),
      })
      .strict(),
    server_now: z.string().datetime({ offset: true }),
  })
  .strict();

const rpcStudyPlanInputsSchema = z
  .object({
    settings: z
      .object({
        target_score: numericNullableSchema.nullable(),
        exam_date: z.string().date().nullable(),
        daily_study_minutes: z.number().int().nonnegative().nullable(),
        time_zone: z.string().min(1).default('Asia/Ho_Chi_Minh'),
      })
      .strict(),
    topics: z.array(
      z
        .object({
          topic_id: z.string().uuid(),
          topic_name: z.string().min(1),
          subject_code: z.string().min(1),
          sort_order: z.number().int(),
          importance_score: numericNullableSchema,
          mastery_score: numericNullableSchema.nullable(),
          last_practiced_at: z.string().datetime({ offset: true }).nullable(),
        })
        .strict(),
    ),
    server_now: z.string().datetime({ offset: true }),
  })
  .strict();

export type StudyPlanOutcome =
  | { readonly ok: true; readonly data: StudentStudyPlanResponse }
  | {
      readonly ok: false;
      readonly kind: 'invalid' | 'conflict' | 'forbidden' | 'unavailable';
      readonly rpcCode?: string;
    };

function mapStudyPlanPayload(raw: z.infer<typeof rpcStudyPlanSchema>) {
  return studentStudyPlanResponseSchema.safeParse({
    plan: raw.plan
      ? {
          id: raw.plan.id,
          title: raw.plan.title,
          startDate: raw.plan.start_date,
          endDate: raw.plan.end_date,
          status: raw.plan.status,
          algorithmVersion: raw.plan.algorithm_version,
          generatedAt: raw.plan.generated_at,
          items: raw.plan.items.map((item) => ({
            id: item.id,
            topicId: item.topic_id,
            topicName: item.topic_name,
            subjectCode: item.subject_code,
            lessonId: item.lesson_id,
            lessonTitle: item.lesson_title,
            taskType: item.task_type,
            scheduledDate: item.scheduled_date,
            targetQuestions: item.target_questions,
            reason: item.reason,
            status: item.status,
          })),
        }
      : null,
    recommendations: raw.recommendations.map((rec) => ({
      id: rec.id,
      topicId: rec.topic_id,
      topicName: rec.topic_name,
      subjectCode: rec.subject_code,
      recommendationType: rec.recommendation_type,
      priorityScore: rec.priority_score,
      reason: rec.reason,
      status: rec.status,
      algorithmVersion: rec.algorithm_version,
      createdAt: rec.created_at,
    })),
    settings: {
      targetScore: raw.settings.target_score,
      examDate: raw.settings.exam_date,
      dailyStudyMinutes: raw.settings.daily_study_minutes,
      timeZone: resolveStudyTimeZone(raw.settings.time_zone),
    },
    serverNow: raw.server_now,
  });
}

function createApiClient(env: SupabaseBindings, accessToken: string) {
  return createClient<Database>(
    env.SUPABASE_URL!,
    env.SUPABASE_PUBLISHABLE_KEY!,
    {
      accessToken: async () => accessToken,
    },
  ).schema('api');
}

export async function readMyStudyPlan(
  env: SupabaseBindings,
  accessToken: string,
): Promise<StudyPlanOutcome> {
  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) {
    return { ok: false, kind: 'unavailable' };
  }
  const supabase = createApiClient(env, accessToken);
  const { data, error } = await supabase.rpc('get_my_study_plan');
  if (error) {
    if (error.code === '42501') return { ok: false, kind: 'forbidden' };
    return { ok: false, kind: 'unavailable' };
  }
  const parsed = rpcStudyPlanSchema.safeParse(data);
  if (!parsed.success) return { ok: false, kind: 'unavailable' };
  const validated = mapStudyPlanPayload(parsed.data);
  if (!validated.success) return { ok: false, kind: 'unavailable' };
  return { ok: true, data: validated.data };
}

export async function generateAndSaveStudyPlan(
  env: SupabaseBindings,
  accessToken: string,
  requestedStartDate?: string,
): Promise<StudyPlanOutcome> {
  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) {
    return { ok: false, kind: 'unavailable' };
  }
  const supabase = createApiClient(env, accessToken);
  const inputsReply = await supabase.rpc('get_study_plan_inputs');
  if (inputsReply.error) {
    if (inputsReply.error.code === '42501') {
      return { ok: false, kind: 'forbidden' };
    }
    return { ok: false, kind: 'unavailable' };
  }

  const parsedInputs = rpcStudyPlanInputsSchema.safeParse(inputsReply.data);
  if (!parsedInputs.success) return { ok: false, kind: 'unavailable' };

  const startDate =
    requestedStartDate ??
    localDateForTimezone(
      parsedInputs.data.server_now,
      parsedInputs.data.settings.time_zone,
    );
  const generated = generateSevenDayStudyPlan({
    startDate,
    referenceNowIso: parsedInputs.data.server_now,
    dailyStudyMinutes: parsedInputs.data.settings.daily_study_minutes,
    targetScore: parsedInputs.data.settings.target_score,
    examDate: parsedInputs.data.settings.exam_date,
    timeZone: parsedInputs.data.settings.time_zone,
    topics: parsedInputs.data.topics.map((topic) => ({
      topicId: topic.topic_id,
      topicName: topic.topic_name,
      subjectCode: topic.subject_code,
      sortOrder: topic.sort_order,
      importanceScore: topic.importance_score,
      masteryScore: topic.mastery_score,
      lastPracticedAt: topic.last_practiced_at,
    })),
  });

  const saveReply = await supabase.rpc('save_my_study_plan', {
    p_title: generated.title,
    p_start_date: generated.startDate,
    p_end_date: generated.endDate,
    p_algorithm_version: generated.algorithmVersion,
    p_items: generated.items.map((item) => ({
      topic_id: item.topicId,
      lesson_id: item.lessonId,
      task_type: item.taskType,
      scheduled_date: item.scheduledDate,
      target_questions: item.targetQuestions,
      reason: item.reason,
    })),
    p_recommendations: generated.recommendations.map((rec) => ({
      topic_id: rec.topicId,
      recommendation_type: rec.recommendationType,
      priority_score: rec.priorityScore,
      reason: rec.reason,
    })),
  });

  if (saveReply.error) {
    if (saveReply.error.code === '42501') {
      return { ok: false, kind: 'forbidden' };
    }
    if (saveReply.error.code === '23505') {
      return { ok: false, kind: 'conflict', rpcCode: saveReply.error.code };
    }
    if (
      saveReply.error.code === '22023' ||
      saveReply.error.code === '22P02' ||
      saveReply.error.code === '23502' ||
      saveReply.error.code === '23503' ||
      saveReply.error.code === '23514'
    ) {
      return { ok: false, kind: 'invalid', rpcCode: saveReply.error.code };
    }
    return { ok: false, kind: 'unavailable', rpcCode: saveReply.error.code };
  }

  const parsed = rpcStudyPlanSchema.safeParse(saveReply.data);
  if (!parsed.success) return { ok: false, kind: 'unavailable' };
  const validated = mapStudyPlanPayload(parsed.data);
  if (!validated.success) return { ok: false, kind: 'unavailable' };
  return { ok: true, data: validated.data };
}

const rpcUpdateStudyPlanItemSchema = z
  .object({
    item: z
      .object({
        id: z.string().uuid(),
        topic_id: z.string().uuid(),
        topic_name: z.string().min(1),
        subject_code: z.string().min(1),
        lesson_id: z.string().uuid().nullable(),
        lesson_title: z.string().nullable(),
        task_type: studyPlanTaskTypeSchema,
        scheduled_date: z.string().date(),
        target_questions: z.number().int().nonnegative(),
        reason: z.string().min(1),
        status: studyPlanItemStatusSchema,
      })
      .strict(),
  })
  .strict();

export type UpdateStudyPlanItemOutcome =
  | { readonly ok: true; readonly data: PatchStudyPlanItemResponse }
  | {
      readonly ok: false;
      readonly kind:
        'invalid' | 'not_found' | 'conflict' | 'forbidden' | 'unavailable';
      readonly rpcCode?: string;
    };

export async function adjustStudyPlanItem(
  env: SupabaseBindings,
  accessToken: string,
  itemId: string,
  patch: PatchStudyPlanItemBody,
): Promise<UpdateStudyPlanItemOutcome> {
  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) {
    return { ok: false, kind: 'unavailable' };
  }
  const supabase = createApiClient(env, accessToken);
  const reply = await supabase.rpc('update_study_plan_item', {
    p_item_id: itemId,
    ...(patch.scheduledDate !== undefined
      ? { p_scheduled_date: patch.scheduledDate }
      : {}),
    ...(patch.targetQuestions !== undefined
      ? { p_target_questions: patch.targetQuestions }
      : {}),
    ...(patch.taskType !== undefined ? { p_task_type: patch.taskType } : {}),
    ...(patch.reason !== undefined ? { p_reason: patch.reason } : {}),
    ...(patch.status !== undefined ? { p_status: patch.status } : {}),
  });

  if (reply.error) {
    if (reply.error.code === '42501') {
      return { ok: false, kind: 'forbidden', rpcCode: reply.error.code };
    }
    if (reply.error.code === 'P0002') {
      return { ok: false, kind: 'not_found', rpcCode: reply.error.code };
    }
    if (reply.error.code === '23505') {
      return { ok: false, kind: 'conflict', rpcCode: reply.error.code };
    }
    if (
      reply.error.code === '22023' ||
      reply.error.code === '22P02' ||
      reply.error.code === '23502' ||
      reply.error.code === '23514'
    ) {
      return { ok: false, kind: 'invalid', rpcCode: reply.error.code };
    }
    return { ok: false, kind: 'unavailable', rpcCode: reply.error.code };
  }

  const parsed = rpcUpdateStudyPlanItemSchema.safeParse(reply.data);
  if (!parsed.success) return { ok: false, kind: 'unavailable' };
  const item = parsed.data.item;
  const validated = patchStudyPlanItemResponseSchema.safeParse({
    item: {
      id: item.id,
      topicId: item.topic_id,
      topicName: item.topic_name,
      subjectCode: item.subject_code,
      lessonId: item.lesson_id,
      lessonTitle: item.lesson_title,
      taskType: item.task_type,
      scheduledDate: item.scheduled_date,
      targetQuestions: item.target_questions,
      reason: item.reason,
      status: item.status,
    },
  });
  if (!validated.success) return { ok: false, kind: 'unavailable' };
  return { ok: true, data: validated.data };
}
