/**
 * Pure, deterministic 7-day study plan generator (T049.2) following Word v2.2 §9 & §34.
 * Turns prioritized topics (from `@vact/shared/recommendation`) into concrete
 * daily tasks (`theory`, `practice`, `review`, `retest`) where every item
 * carries a human-readable Vietnamese `reason` and zero duplicate
 * `(topicId, scheduledDate, taskType)` slots.
 */

import {
  RECOMMENDATION_ALGORITHM_VERSION,
  calculateForgettingScore,
  daysBetweenUtcDates,
  recommend,
  type RecommendationActionLevel,
} from './recommendation';

export type StudyPlanTaskType = 'theory' | 'practice' | 'review' | 'retest';

export interface StudyPlanTopicCandidate {
  readonly topicId: string;
  readonly topicName: string;
  readonly subjectCode: string;
  readonly sortOrder: number;
  readonly masteryScore: number | null;
  readonly importanceScore: number;
  readonly lastPracticedAt: string | null;
}

export const DEFAULT_STUDY_TIME_ZONE = 'Asia/Ho_Chi_Minh';

export interface StudyTimeBudget {
  readonly maxMinutes: number | null;
  readonly targetQuestionsPerTask: number;
  readonly maxTasksPerDay: number;
}

/** Conversion table from `daily_study_minutes` to question and task budgets (T050.1). */
export const STUDY_TIME_BUDGET_TABLE: readonly StudyTimeBudget[] = [
  { maxMinutes: 20, targetQuestionsPerTask: 5, maxTasksPerDay: 1 },
  { maxMinutes: 35, targetQuestionsPerTask: 8, maxTasksPerDay: 1 },
  { maxMinutes: 50, targetQuestionsPerTask: 10, maxTasksPerDay: 1 },
  { maxMinutes: 75, targetQuestionsPerTask: 15, maxTasksPerDay: 2 },
  { maxMinutes: null, targetQuestionsPerTask: 20, maxTasksPerDay: 2 },
];

export interface GenerateStudyPlanInput {
  readonly startDate: string;
  readonly referenceNowIso: string;
  readonly dailyStudyMinutes: number | null;
  readonly targetScore: number | null;
  readonly examDate?: string | null;
  readonly timeZone?: string | null;
  readonly topics: readonly StudyPlanTopicCandidate[];
}

export interface GeneratedStudyPlanItem {
  readonly topicId: string;
  readonly lessonId: null;
  readonly taskType: StudyPlanTaskType;
  readonly scheduledDate: string;
  readonly targetQuestions: number;
  readonly reason: string;
}

export interface GeneratedRecommendationRecord {
  readonly topicId: string;
  readonly recommendationType: RecommendationActionLevel | 'diagnostic';
  readonly priorityScore: number | null;
  readonly reason: string;
}

export interface GeneratedStudyPlan {
  readonly title: string;
  readonly startDate: string;
  readonly endDate: string;
  readonly planDays: number;
  readonly timeZone: string;
  readonly maxTasksPerDay: number;
  readonly algorithmVersion: typeof RECOMMENDATION_ALGORITHM_VERSION;
  readonly dailyQuestionsTarget: number;
  readonly items: readonly GeneratedStudyPlanItem[];
  readonly recommendations: readonly GeneratedRecommendationRecord[];
}

/** Resolves the daily question and task-count budget for `daily_study_minutes` (T050.1). */
export function studyBudgetForMinutes(dailyStudyMinutes: number | null): {
  readonly targetQuestionsPerTask: number;
  readonly maxTasksPerDay: number;
} {
  const minutes =
    dailyStudyMinutes !== null && dailyStudyMinutes > 0
      ? dailyStudyMinutes
      : 45;
  for (const row of STUDY_TIME_BUDGET_TABLE) {
    if (row.maxMinutes === null || minutes <= row.maxMinutes) {
      return {
        targetQuestionsPerTask: row.targetQuestionsPerTask,
        maxTasksPerDay: row.maxTasksPerDay,
      };
    }
  }
  return { targetQuestionsPerTask: 20, maxTasksPerDay: 2 };
}

/** Converts daily study minutes into a bounded per-task question count. */
export function targetQuestionsForMinutes(
  dailyStudyMinutes: number | null,
): number {
  return studyBudgetForMinutes(dailyStudyMinutes).targetQuestionsPerTask;
}

/** Validates an IANA time zone name and returns `'Asia/Ho_Chi_Minh'` if invalid. */
export function resolveStudyTimeZone(timeZone?: string | null): string {
  const candidate = timeZone?.trim();
  if (!candidate) return DEFAULT_STUDY_TIME_ZONE;
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: candidate });
    return candidate;
  } catch {
    return DEFAULT_STUDY_TIME_ZONE;
  }
}

/**
 * Formats an ISO timestamp into the local `YYYY-MM-DD` calendar date inside
 * the student's time zone (falling back to `'Asia/Ho_Chi_Minh'`).
 */
export function localDateForTimezone(
  isoTimestamp: string,
  timeZone?: string | null,
): string {
  const resolvedZone = resolveStudyTimeZone(timeZone);
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    throw new RangeError('referenceNowIso must be a valid ISO timestamp.');
  }
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: resolvedZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function addDaysUtc(isoDate: string, days: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    throw new RangeError('startDate must be a valid YYYY-MM-DD date.');
  }
  const ms = Date.parse(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== isoDate) {
    throw new RangeError('startDate must be a valid YYYY-MM-DD date.');
  }
  const date = new Date(ms + days * 86_400_000);
  return date.toISOString().slice(0, 10);
}

function buildRecommendationReason(
  topicName: string,
  masteryScore: number | null,
  importanceScore: number,
  priorityScore: number | null,
  daysSince: number | null,
): string {
  if (masteryScore === null || priorityScore === null) {
    return `Chưa đủ dữ liệu đánh giá chuyên đề "${topicName}" — cần luyện chẩn đoán để xác định mức độ nắm vững.`;
  }
  const recencyText =
    daysSince === null
      ? 'chưa từng luyện tập'
      : daysSince === 0
        ? 'vừa ôn hôm nay'
        : `đã ${daysSince} ngày chưa ôn`;
  return `Điểm ưu tiên ${priorityScore} (nắm vững ${masteryScore}%, độ quan trọng ${importanceScore}/100, ${recencyText}).`;
}

/**
 * Generates a deterministic 7-day study plan cycling prioritized topics through
 * `theory` → `practice` → `review` → `retest` tasks.
 */
export function generateSevenDayStudyPlan(
  input: GenerateStudyPlanInput,
): GeneratedStudyPlan {
  const resolvedTimeZone = resolveStudyTimeZone(input.timeZone);
  let planDays = 7;
  if (input.examDate) {
    const startMs = Date.parse(`${input.startDate}T00:00:00Z`);
    const examMs = Date.parse(`${input.examDate}T00:00:00Z`);
    if (
      /^\d{4}-\d{2}-\d{2}$/.test(input.examDate) &&
      !Number.isNaN(startMs) &&
      !Number.isNaN(examMs) &&
      new Date(examMs).toISOString().slice(0, 10) === input.examDate
    ) {
      const diffDays = Math.floor((examMs - startMs) / 86_400_000);
      if (diffDays >= 0 && diffDays < 6) {
        planDays = diffDays + 1;
      }
    }
  }
  const endDate = addDaysUtc(input.startDate, planDays - 1);
  const budget = studyBudgetForMinutes(input.dailyStudyMinutes);
  const perTaskQuestions = budget.targetQuestionsPerTask;
  const horizonLabel = planDays === 7 ? '7 ngày' : `${planDays} ngày`;
  const title =
    input.targetScore !== null
      ? `Lộ trình ${horizonLabel} hướng tới ${Math.round(input.targetScore)} điểm`
      : `Lộ trình ôn tập ${horizonLabel}`;

  if (input.topics.length === 0) {
    return {
      title,
      startDate: input.startDate,
      endDate,
      planDays,
      timeZone: resolvedTimeZone,
      maxTasksPerDay: budget.maxTasksPerDay,
      algorithmVersion: RECOMMENDATION_ALGORITHM_VERSION,
      dailyQuestionsTarget: perTaskQuestions,
      items: [],
      recommendations: [],
    };
  }

  const metaById = new Map<
    string,
    { topic: StudyPlanTopicCandidate; daysSince: number | null }
  >();
  const recInputs = [];
  for (const topic of input.topics) {
    if (metaById.has(topic.topicId)) {
      throw new RangeError(
        `Duplicate topicId in study plan input: ${topic.topicId}`,
      );
    }
    const daysSince = daysBetweenUtcDates(
      topic.lastPracticedAt,
      input.referenceNowIso,
    );
    metaById.set(topic.topicId, { topic, daysSince });
    recInputs.push({
      topicId: topic.topicId,
      sortOrder: topic.sortOrder,
      masteryScore: topic.masteryScore,
      importanceScore: topic.importanceScore,
      forgettingScore: calculateForgettingScore(daysSince),
    });
  }

  const recResult = recommend({ topics: recInputs });
  const recommendations: GeneratedRecommendationRecord[] = recResult.topics
    .slice(0, 200)
    .map((rec) => {
      const meta = metaById.get(rec.topicId);
      const topicName = meta?.topic.topicName ?? rec.topicId;
      return {
        topicId: rec.topicId,
        recommendationType: rec.actionLevel ?? 'diagnostic',
        priorityScore: rec.priorityScore,
        reason: buildRecommendationReason(
          topicName,
          rec.masteryScore,
          rec.importanceScore,
          rec.priorityScore,
          meta?.daysSince ?? null,
        ),
      };
    });

  // Pick up to 3 top topics for the 7-day cycle (prioritized topics first, diagnostics as fallback).
  const focusTopics = recResult.topics.slice(0, 3);
  const items: GeneratedStudyPlanItem[] = [];
  const usedSlots = new Set<string>();

  const pushItem = (
    dayOffset: number,
    topicId: string,
    taskType: StudyPlanTaskType,
    targetQuestions: number,
    reason: string,
  ) => {
    const scheduledDate = addDaysUtc(input.startDate, dayOffset);
    const key = `${topicId}|${scheduledDate}|${taskType}`;
    if (usedSlots.has(key)) return;
    usedSlots.add(key);
    items.push({
      topicId,
      lessonId: null,
      taskType,
      scheduledDate,
      targetQuestions,
      reason,
    });
  };

  // Word §9 pattern across 7 days: theory -> practice -> review -> retest.
  const primary = focusTopics[0];
  const secondary = focusTopics[1] ?? primary;
  const tertiary = focusTopics[2] ?? secondary;

  const labelFor = (topicId: string) =>
    metaById.get(topicId)?.topic.topicName ?? topicId;
  const recReasonFor = (topicId: string) =>
    recommendations.find((r) => r.topicId === topicId)?.reason ?? '';

  const templates: ReadonlyArray<{
    readonly dayOffset: number;
    readonly topicId: string;
    readonly taskType: StudyPlanTaskType;
    readonly targetQuestions: number;
    readonly reason: string;
  }> = [
    {
      dayOffset: 0,
      topicId: primary.topicId,
      taskType: 'theory',
      targetQuestions: 0,
      reason: `Củng cố nền tảng "${labelFor(primary.topicId)}": ${recReasonFor(primary.topicId)}`,
    },
    {
      dayOffset: 1,
      topicId: primary.topicId,
      taskType: 'practice',
      targetQuestions: perTaskQuestions,
      reason: `Luyện tập trọng tâm "${labelFor(primary.topicId)}" sau bước lý thuyết để tăng độ chính xác.`,
    },
    {
      dayOffset: 2,
      topicId: secondary.topicId,
      taskType: 'theory',
      targetQuestions: 0,
      reason: `Ôn lại khái niệm chính của "${labelFor(secondary.topicId)}": ${recReasonFor(secondary.topicId)}`,
    },
    {
      dayOffset: 3,
      topicId: secondary.topicId,
      taskType: 'practice',
      targetQuestions: perTaskQuestions,
      reason: `Thực hành ${perTaskQuestions} câu cho "${labelFor(secondary.topicId)}" nhằm củng cố kiến thức.`,
    },
    {
      dayOffset: 4,
      topicId: tertiary.topicId,
      taskType: 'review',
      targetQuestions: perTaskQuestions,
      reason: `Tổng hợp & ôn tập nhanh "${labelFor(tertiary.topicId)}": ${recReasonFor(tertiary.topicId)}`,
    },
    {
      dayOffset: 5,
      topicId: primary.topicId,
      taskType: 'review',
      targetQuestions: Math.max(5, Math.round(perTaskQuestions * 0.8)),
      reason: `Ôn lại câu từng sai và tổng hợp lỗi của "${labelFor(primary.topicId)}" trước bài kiểm tra lại.`,
    },
    {
      dayOffset: 6,
      topicId: primary.topicId,
      taskType: 'retest',
      targetQuestions: perTaskQuestions,
      reason: `Kiểm tra lại "${labelFor(primary.topicId)}" để đánh giá mức tiến bộ sau 1 tuần ôn tập.`,
    },
  ];

  // Compress cleanly when exam_date is fewer than 7 days away while keeping priority order.
  if (planDays === 1) {
    pushItem(
      0,
      primary.topicId,
      'retest',
      perTaskQuestions,
      `Tổng ôn nước rút "${labelFor(primary.topicId)}" cho ngày thi: ${recReasonFor(primary.topicId)}`,
    );
  } else {
    for (const slot of templates) {
      if (slot.dayOffset >= planDays) break;
      pushItem(
        slot.dayOffset,
        slot.topicId,
        slot.taskType,
        slot.targetQuestions,
        slot.reason,
      );
    }
  }

  return {
    title,
    startDate: input.startDate,
    endDate,
    planDays,
    timeZone: resolvedTimeZone,
    maxTasksPerDay: budget.maxTasksPerDay,
    algorithmVersion: RECOMMENDATION_ALGORITHM_VERSION,
    dailyQuestionsTarget: perTaskQuestions,
    items,
    recommendations,
  };
}
