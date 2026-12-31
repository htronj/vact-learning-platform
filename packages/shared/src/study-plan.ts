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

export interface GenerateStudyPlanInput {
  readonly startDate: string;
  readonly referenceNowIso: string;
  readonly dailyStudyMinutes: number | null;
  readonly targetScore: number | null;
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
  readonly algorithmVersion: typeof RECOMMENDATION_ALGORITHM_VERSION;
  readonly dailyQuestionsTarget: number;
  readonly items: readonly GeneratedStudyPlanItem[];
  readonly recommendations: readonly GeneratedRecommendationRecord[];
}

/** Converts daily study minutes into a bounded per-task question count. */
export function targetQuestionsForMinutes(
  dailyStudyMinutes: number | null,
): number {
  const minutes =
    dailyStudyMinutes !== null && dailyStudyMinutes > 0
      ? dailyStudyMinutes
      : 45;
  if (minutes <= 20) return 5;
  if (minutes <= 35) return 8;
  if (minutes <= 50) return 10;
  if (minutes <= 75) return 15;
  return 20;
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
  const endDate = addDaysUtc(input.startDate, 6);
  const perTaskQuestions = targetQuestionsForMinutes(input.dailyStudyMinutes);
  const title =
    input.targetScore !== null
      ? `Lộ trình 7 ngày hướng tới ${Math.round(input.targetScore)} điểm`
      : 'Lộ trình ôn tập 7 ngày';

  if (input.topics.length === 0) {
    return {
      title,
      startDate: input.startDate,
      endDate,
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

  pushItem(
    0,
    primary.topicId,
    'theory',
    0,
    `Củng cố nền tảng "${labelFor(primary.topicId)}": ${recReasonFor(primary.topicId)}`,
  );
  pushItem(
    1,
    primary.topicId,
    'practice',
    perTaskQuestions,
    `Luyện tập trọng tâm "${labelFor(primary.topicId)}" sau bước lý thuyết để tăng độ chính xác.`,
  );
  pushItem(
    2,
    secondary.topicId,
    'theory',
    0,
    `Ôn lại khái niệm chính của "${labelFor(secondary.topicId)}": ${recReasonFor(secondary.topicId)}`,
  );
  pushItem(
    3,
    secondary.topicId,
    'practice',
    perTaskQuestions,
    `Thực hành ${perTaskQuestions} câu cho "${labelFor(secondary.topicId)}" nhằm củng cố kiến thức.`,
  );
  pushItem(
    4,
    tertiary.topicId,
    'review',
    perTaskQuestions,
    `Tổng hợp & ôn tập nhanh "${labelFor(tertiary.topicId)}": ${recReasonFor(tertiary.topicId)}`,
  );
  pushItem(
    5,
    primary.topicId,
    'review',
    Math.max(5, Math.round(perTaskQuestions * 0.8)),
    `Ôn lại câu từng sai và tổng hợp lỗi của "${labelFor(primary.topicId)}" trước bài kiểm tra lại.`,
  );
  pushItem(
    6,
    primary.topicId,
    'retest',
    perTaskQuestions,
    `Kiểm tra lại "${labelFor(primary.topicId)}" để đánh giá mức tiến bộ sau 1 tuần ôn tập.`,
  );

  return {
    title,
    startDate: input.startDate,
    endDate,
    algorithmVersion: RECOMMENDATION_ALGORITHM_VERSION,
    dailyQuestionsTarget: perTaskQuestions,
    items,
    recommendations,
  };
}
