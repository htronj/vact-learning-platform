/**
 * Pure mastery score calculation per Word v2.2 §40:
 *   M = 0.6 * A + 0.4 * R
 * where `A` is cumulative accuracy (0..100) and `R` is recent accuracy (0..100).
 * Rounded half-away-from-zero to 2 decimal places to align with PostgreSQL
 * `numeric(5, 2)` (`core.student_topic_stats.mastery_score`).
 */

function assertAccuracyRange(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0 || value > 100) {
    throw new RangeError(`${label} must be a finite number in [0, 100].`);
  }
}

function toExactHundredths(value: number): number | null {
  const rounded = Math.round(value * 100);
  return rounded / 100 === value ? rounded : null;
}

/**
 * Computes mastery score `M = 0.6 * A + 0.4 * R` rounded to 2 decimal places.
 * Uses exact integer hundredths when both inputs have at most 2 decimals to
 * prevent IEEE-754 drift (and falls back to scaled rounding for unrounded floats
 * such as `calculateTopicAccuracy` outputs).
 */
export function calculateMasteryScore(
  cumulativeAccuracy: number,
  recentAccuracy: number,
): number {
  assertAccuracyRange(cumulativeAccuracy, 'cumulativeAccuracy');
  assertAccuracyRange(recentAccuracy, 'recentAccuracy');

  const aHundredths = toExactHundredths(cumulativeAccuracy);
  const rHundredths = toExactHundredths(recentAccuracy);

  if (aHundredths !== null && rHundredths !== null) {
    // 6 * aHundredths + 4 * rHundredths yields exact thousandths of a point.
    const thousandths = 6 * aHundredths + 4 * rHundredths;
    return Math.floor((thousandths + 5) / 10) / 100;
  }

  return (
    Math.floor((0.6 * cumulativeAccuracy + 0.4 * recentAccuracy) * 100 + 0.5) /
    100
  );
}

/** Minimum distinct answered questions required before reporting mastery (Word v2.2 §40). */
export const MIN_MASTERY_DISTINCT_QUESTIONS = 10;

export const INSUFFICIENT_MASTERY_LABEL = 'Chưa đủ dữ liệu';
export const INSUFFICIENT_MASTERY_ACTION =
  'Làm thêm bài kiểm tra bổ sung để đủ dữ liệu đánh giá năng lực.';

export interface TopicMasteryInput {
  readonly distinctQuestionCount: number;
  readonly cumulativeAccuracy: number | null;
  readonly recentAccuracy: number | null;
  readonly minDistinctQuestions?: number;
}

export type TopicMasteryEvaluation =
  | {
      readonly status: 'insufficient_data';
      readonly masteryScore: null;
      readonly distinctQuestionCount: number;
      readonly minDistinctQuestions: number;
      readonly remainingQuestions: number;
      readonly label: typeof INSUFFICIENT_MASTERY_LABEL;
      readonly suggestedAction: typeof INSUFFICIENT_MASTERY_ACTION;
    }
  | {
      readonly status: 'sufficient';
      readonly masteryScore: number;
      readonly distinctQuestionCount: number;
      readonly minDistinctQuestions: number;
      readonly remainingQuestions: 0;
    };

/**
 * Evaluates topic mastery with the minimum distinct-question data threshold.
 * When sample count is below `minDistinctQuestions` (default 10) or either
 * accuracy input is `null`, returns `insufficient_data` with a supplementary
 * practice suggestion — never defaulting to weak or `0`.
 */
export function evaluateTopicMastery(
  input: TopicMasteryInput,
): TopicMasteryEvaluation {
  const minDistinctQuestions =
    input.minDistinctQuestions ?? MIN_MASTERY_DISTINCT_QUESTIONS;

  if (
    !Number.isInteger(input.distinctQuestionCount) ||
    input.distinctQuestionCount < 0
  ) {
    throw new RangeError(
      'distinctQuestionCount must be a non-negative integer.',
    );
  }
  if (!Number.isInteger(minDistinctQuestions) || minDistinctQuestions <= 0) {
    throw new RangeError('minDistinctQuestions must be a positive integer.');
  }

  if (
    input.distinctQuestionCount < minDistinctQuestions ||
    input.cumulativeAccuracy === null ||
    input.recentAccuracy === null
  ) {
    return {
      status: 'insufficient_data',
      masteryScore: null,
      distinctQuestionCount: input.distinctQuestionCount,
      minDistinctQuestions,
      remainingQuestions: Math.max(
        0,
        minDistinctQuestions - input.distinctQuestionCount,
      ),
      label: INSUFFICIENT_MASTERY_LABEL,
      suggestedAction: INSUFFICIENT_MASTERY_ACTION,
    };
  }

  return {
    status: 'sufficient',
    masteryScore: calculateMasteryScore(
      input.cumulativeAccuracy,
      input.recentAccuracy,
    ),
    distinctQuestionCount: input.distinctQuestionCount,
    minDistinctQuestions,
    remainingQuestions: 0,
  };
}

export type MasteryBand =
  'insufficient_data' | 'foundation' | 'review' | 'proficient' | 'mastered';

export interface MasteryInterpretation {
  readonly band: MasteryBand;
  readonly rangeLabel: '0–39' | '40–59' | '60–79' | '80–100' | null;
  readonly label: string;
  readonly suggestedAction: string | null;
}

/**
 * Maps a numeric mastery score (`0..100`) or `null` to its Word v2.2 §40
 * Vietnamese interpretation band. Decimal boundaries use half-open intervals
 * (`[0, 40)`, `[40, 60)`, `[60, 80)`, `[80, 100]`) so no score falls into a gap.
 */
export function interpretMasteryScore(
  masteryScore: number | null,
): MasteryInterpretation {
  if (masteryScore === null) {
    return {
      band: 'insufficient_data',
      rangeLabel: null,
      label: INSUFFICIENT_MASTERY_LABEL,
      suggestedAction: INSUFFICIENT_MASTERY_ACTION,
    };
  }

  assertAccuracyRange(masteryScore, 'masteryScore');

  if (masteryScore < 40) {
    return {
      band: 'foundation',
      rangeLabel: '0–39',
      label: 'Ưu tiên kiến thức nền',
      suggestedAction: null,
    };
  }
  if (masteryScore < 60) {
    return {
      band: 'review',
      rangeLabel: '40–59',
      label: 'Cần ôn tập thêm',
      suggestedAction: null,
    };
  }
  if (masteryScore < 80) {
    return {
      band: 'proficient',
      rangeLabel: '60–79',
      label: 'Khá, cần củng cố',
      suggestedAction: null,
    };
  }
  return {
    band: 'mastered',
    rangeLabel: '80–100',
    label: 'Thành thạo tốt, duy trì',
    suggestedAction: null,
  };
}
