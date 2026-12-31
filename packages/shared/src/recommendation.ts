/**
 * Pure, deterministic, AI-free topic recommendation engine (T046.1–T046.3).
 *
 * - Zero network, database, or AI dependencies.
 * - Identical inputs always yield identical outputs regardless of input order.
 * - Priority formula aligns with Word v2.2 & T047: `P = 0.5W + 0.3I + 0.2F`
 *   where `W = 100 - M` (`M` = mastery score in [0, 100]).
 * - When `masteryScore` is `null` (insufficient data), weakness defaults to
 *   `null` and the topic is marked `insufficient_data` so callers can schedule
 *   a diagnostic instead of treating it as weak or `0`.
 */

export const RECOMMENDATION_ALGORITHM_VERSION = 'v1.0.0' as const;

export const PRIORITY_WEIGHT_WEAKNESS = 0.5;
export const PRIORITY_WEIGHT_IMPORTANCE = 0.3;
export const PRIORITY_WEIGHT_FORGETTING = 0.2;

export type RecommendationStatus = 'ranked' | 'insufficient_data';

export type RecommendationActionLevel = 'priority' | 'normal' | 'maintain';

export const RECOMMENDATION_ACTION_LABELS: Readonly<
  Record<RecommendationActionLevel, string>
> = {
  priority: 'Ưu tiên đưa vào lộ trình',
  normal: 'Ôn tập thông thường',
  maintain: 'Duy trì định kỳ',
};

/**
 * Piecewise-linear milestones mapping elapsed days since last practice to
 * revision need score `F` in `[0, 100]` (T047.3).
 * Never-practiced (`null`) and `>= 21` days both map to `100`.
 */
export const FORGETTING_SCORE_TABLE: readonly {
  readonly days: number;
  readonly score: number;
}[] = [
  { days: 0, score: 0 },
  { days: 1, score: 10 },
  { days: 3, score: 30 },
  { days: 7, score: 60 },
  { days: 14, score: 85 },
  { days: 21, score: 100 },
];

export interface RecommendationTopicInput {
  readonly topicId: string;
  readonly sortOrder: number;
  /** Mastery score in [0, 100], or `null` when below the minimum data threshold. */
  readonly masteryScore: number | null;
  /** Topic importance score in [0, 100]. */
  readonly importanceScore: number;
  /** Forgetting / revision need score in [0, 100]. */
  readonly forgettingScore: number;
}

export interface RecommendationInput {
  readonly topics: readonly RecommendationTopicInput[];
}

export interface RecommendedTopic {
  readonly topicId: string;
  readonly sortOrder: number;
  readonly status: RecommendationStatus;
  readonly masteryScore: number | null;
  readonly weaknessScore: number | null;
  readonly importanceScore: number;
  readonly forgettingScore: number;
  readonly priorityScore: number | null;
  readonly actionLevel: RecommendationActionLevel | null;
  readonly rank: number;
}

export interface RecommendationResult {
  readonly algorithmVersion: typeof RECOMMENDATION_ALGORITHM_VERSION;
  readonly aiEnabled: false;
  readonly topics: readonly RecommendedTopic[];
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function assertScoreInRange(name: string, value: number): void {
  if (!Number.isFinite(value) || value < 0 || value > 100) {
    throw new RangeError(`${name} must be a finite number in [0, 100].`);
  }
}

function assertTopicInput(topic: RecommendationTopicInput): void {
  if (typeof topic.topicId !== 'string' || topic.topicId.trim() === '') {
    throw new RangeError('topicId must be a non-empty string.');
  }
  if (!Number.isInteger(topic.sortOrder)) {
    throw new RangeError('sortOrder must be an integer.');
  }
  if (topic.masteryScore !== null) {
    assertScoreInRange('masteryScore', topic.masteryScore);
  }
  assertScoreInRange('importanceScore', topic.importanceScore);
  assertScoreInRange('forgettingScore', topic.forgettingScore);
}

export interface PriorityScoreInput {
  /** Mastery score in [0, 100]. */
  readonly masteryScore: number;
  /** Topic importance score in [0, 100]. */
  readonly importanceScore: number;
  /** Forgetting / revision need score in [0, 100]. */
  readonly forgettingScore: number;
}

export interface PriorityScoreBreakdown {
  readonly masteryScore: number;
  readonly weaknessScore: number;
  readonly importanceScore: number;
  readonly forgettingScore: number;
  readonly priorityScore: number;
}

/**
 * Computes the priority score `P = 0.5W + 0.3I + 0.2F` with `W = 100 - M`.
 * All inputs must be finite numbers in `[0, 100]`.
 */
export function calculatePriorityScore(
  input: PriorityScoreInput,
): PriorityScoreBreakdown {
  assertScoreInRange('masteryScore', input.masteryScore);
  assertScoreInRange('importanceScore', input.importanceScore);
  assertScoreInRange('forgettingScore', input.forgettingScore);

  const mHundredths = Math.round((input.masteryScore + Number.EPSILON) * 100);
  const wHundredths = 10_000 - mHundredths;
  const iHundredths = Math.round(
    (input.importanceScore + Number.EPSILON) * 100,
  );
  const fHundredths = Math.round(
    (input.forgettingScore + Number.EPSILON) * 100,
  );

  // Exact integer math in thousandths to eliminate IEEE-754 half-up drift (e.g. 39.975 -> 39.98).
  const pThousandths = 5 * wHundredths + 3 * iHundredths + 2 * fHundredths;
  const priorityScore = Math.floor((pThousandths + 5) / 10) / 100;

  return {
    masteryScore: mHundredths / 100,
    weaknessScore: wHundredths / 100,
    importanceScore: iHundredths / 100,
    forgettingScore: fHundredths / 100,
    priorityScore,
  };
}

/**
 * Computes the revision-need score `F` in `[0, 100]` using piecewise linear
 * interpolation over `FORGETTING_SCORE_TABLE` (T047.3).
 * `null` (never practiced) returns `100`; negative/non-finite inputs throw.
 */
export function calculateForgettingScore(
  daysSinceLastPractice: number | null,
): number {
  if (daysSinceLastPractice === null) return 100;
  if (!Number.isFinite(daysSinceLastPractice) || daysSinceLastPractice < 0) {
    throw new RangeError(
      'daysSinceLastPractice must be null or a finite non-negative number.',
    );
  }

  const first = FORGETTING_SCORE_TABLE[0];
  const last = FORGETTING_SCORE_TABLE[FORGETTING_SCORE_TABLE.length - 1];
  if (daysSinceLastPractice <= first.days) return first.score;
  if (daysSinceLastPractice >= last.days) return last.score;

  for (let i = 0; i < FORGETTING_SCORE_TABLE.length - 1; i += 1) {
    const start = FORGETTING_SCORE_TABLE[i];
    const end = FORGETTING_SCORE_TABLE[i + 1];
    if (
      daysSinceLastPractice >= start.days &&
      daysSinceLastPractice <= end.days
    ) {
      const ratio =
        (daysSinceLastPractice - start.days) / (end.days - start.days);
      return round2(start.score + ratio * (end.score - start.score));
    }
  }

  return last.score;
}

/**
 * Returns whole elapsed UTC days between `lastPracticedAtIso` and
 * `referenceNowIso`, or `null` when never practiced.
 */
export function daysBetweenUtcDates(
  lastPracticedAtIso: string | null,
  referenceNowIso: string,
): number | null {
  if (lastPracticedAtIso === null) return null;
  const lastMs = Date.parse(lastPracticedAtIso);
  const refMs = Date.parse(referenceNowIso);
  if (Number.isNaN(lastMs) || Number.isNaN(refMs)) {
    throw new RangeError('Timestamps must be valid ISO date strings.');
  }
  if (lastMs >= refMs) return 0;
  return Math.floor((refMs - lastMs) / 86_400_000);
}

/**
 * Classifies a priority score `P` in `[0, 100]` into its action level (T047.4):
 * - `>= 70`: `'priority'`
 * - `45..69.99`: `'normal'`
 * - `< 45`: `'maintain'`
 */
export function classifyActionLevel(
  priorityScore: number,
): RecommendationActionLevel {
  assertScoreInRange('priorityScore', priorityScore);
  if (priorityScore >= 70) return 'priority';
  if (priorityScore >= 45) return 'normal';
  return 'maintain';
}

function compareTopics(a: RecommendedTopic, b: RecommendedTopic): number {
  // Ranked topics with computed priority come before insufficient_data diagnostics.
  if (a.priorityScore !== null && b.priorityScore === null) return -1;
  if (a.priorityScore === null && b.priorityScore !== null) return 1;

  if (a.priorityScore !== null && b.priorityScore !== null) {
    if (b.priorityScore !== a.priorityScore) {
      return b.priorityScore - a.priorityScore;
    }
  }

  // Tie-break: lower mastery first, then sortOrder asc, then topicId asc.
  if (a.masteryScore !== null && b.masteryScore !== null) {
    if (a.masteryScore !== b.masteryScore) {
      return a.masteryScore - b.masteryScore;
    }
  }
  if (a.sortOrder !== b.sortOrder) {
    return a.sortOrder - b.sortOrder;
  }
  if (a.topicId < b.topicId) return -1;
  if (a.topicId > b.topicId) return 1;
  return 0;
}

/**
 * Computes a reproducible, prioritized list of topics for a learner.
 * Pure function: never mutates `input`, never reads globals or environment,
 * and never performs I/O.
 */
export function recommend(input: RecommendationInput): RecommendationResult {
  const scored: RecommendedTopic[] = input.topics.map((topic) => {
    assertTopicInput(topic);

    if (topic.masteryScore === null) {
      return {
        topicId: topic.topicId,
        sortOrder: topic.sortOrder,
        status: 'insufficient_data',
        masteryScore: null,
        weaknessScore: null,
        importanceScore: round2(topic.importanceScore),
        forgettingScore: round2(topic.forgettingScore),
        priorityScore: null,
        actionLevel: null,
        rank: 0,
      };
    }

    const breakdown = calculatePriorityScore({
      masteryScore: topic.masteryScore,
      importanceScore: topic.importanceScore,
      forgettingScore: topic.forgettingScore,
    });

    return {
      topicId: topic.topicId,
      sortOrder: topic.sortOrder,
      status: 'ranked',
      masteryScore: breakdown.masteryScore,
      weaknessScore: breakdown.weaknessScore,
      importanceScore: breakdown.importanceScore,
      forgettingScore: breakdown.forgettingScore,
      priorityScore: breakdown.priorityScore,
      actionLevel: classifyActionLevel(breakdown.priorityScore),
      rank: 0,
    };
  });

  scored.sort(compareTopics);

  const ranked: RecommendedTopic[] = scored.map((item, index) => ({
    ...item,
    rank: index + 1,
  }));

  return {
    algorithmVersion: RECOMMENDATION_ALGORITHM_VERSION,
    aiEnabled: false,
    topics: ranked,
  };
}
