import type { GradedOutcome } from '../assessment/scoring';

/** Default sliding window size (pending mentor confirmation per T042.2). */
export const DEFAULT_RECENT_WINDOW_SIZE = 20;

export interface RecentAnswerRecord {
  readonly questionId: string;
  readonly answeredAt: string | Date;
  readonly outcome: GradedOutcome;
  /** Optional topic weight (0 < w <= 1 with up to 4 decimals); defaults to 1. */
  readonly weight?: number;
}

export interface RecentAccuracyResult {
  readonly windowSize: number;
  readonly distinctQuestionCount: number;
  readonly correctCount: number;
  readonly wrongCount: number;
  /** Percentage in [0, 100] rounded half-away-from-zero to 2 decimals, or null when 0 answered distinct questions. */
  readonly accuracy: number | null;
}

const WEIGHT_SCALE = 10_000;

function toTimestamp(value: string | Date): number {
  const ms = value instanceof Date ? value.getTime() : Date.parse(value);
  if (!Number.isFinite(ms)) {
    throw new RangeError(`Invalid answeredAt timestamp: ${String(value)}`);
  }
  return ms;
}

function toWeightUnits(weight: number | undefined): number {
  const w = weight ?? 1;
  const units = Math.round(w * WEIGHT_SCALE);
  if (
    !Number.isFinite(w) ||
    !Number.isInteger(units) ||
    units <= 0 ||
    units > WEIGHT_SCALE ||
    units / WEIGHT_SCALE !== w
  ) {
    throw new RangeError(
      'Topic weight must be in (0, 1] with up to 4 decimal places.',
    );
  }
  return units;
}

/**
 * Computes recent accuracy `R` over the latest `windowSize` distinct answered
 * questions per Word v2.2 §40.
 *
 * - Blank answers are excluded so blanks never count as wrong or overwrite a
 *   previous answered attempt.
 * - Repeated attempts on the same `questionId` collapse to its most recent
 *   answered outcome (repeating one question 5 times counts as 1 distinct question).
 * - Returns `accuracy: null` when no distinct answered questions exist.
 */
export function calculateRecentAccuracy(
  records: readonly RecentAnswerRecord[],
  windowSize: number = DEFAULT_RECENT_WINDOW_SIZE,
): RecentAccuracyResult {
  if (!Number.isInteger(windowSize) || windowSize <= 0) {
    throw new RangeError('windowSize must be a positive integer.');
  }

  const latestByQuestion = new Map<
    string,
    {
      timestamp: number;
      outcome: 'correct' | 'wrong';
      weightUnits: number;
      index: number;
    }
  >();

  records.forEach((record, index) => {
    if (!record.questionId || record.questionId.trim() === '') {
      throw new RangeError('questionId must be a non-empty string.');
    }
    const timestamp = toTimestamp(record.answeredAt);
    const weightUnits = toWeightUnits(record.weight);
    if (record.outcome === 'blank') return;

    const existing = latestByQuestion.get(record.questionId);
    if (
      !existing ||
      timestamp > existing.timestamp ||
      (timestamp === existing.timestamp && index > existing.index)
    ) {
      latestByQuestion.set(record.questionId, {
        timestamp,
        outcome: record.outcome,
        weightUnits,
        index,
      });
    }
  });

  const windowed = [...latestByQuestion.values()]
    .sort((a, b) => b.timestamp - a.timestamp || b.index - a.index)
    .slice(0, windowSize);

  let totalWeight = 0;
  let correctWeight = 0;
  let correctCount = 0;
  let wrongCount = 0;

  for (const item of windowed) {
    totalWeight += item.weightUnits;
    if (item.outcome === 'correct') {
      correctCount += 1;
      correctWeight += item.weightUnits;
    } else {
      wrongCount += 1;
    }
  }

  const accuracy =
    totalWeight === 0
      ? null
      : Math.floor((correctWeight * 20_000 + totalWeight) / (totalWeight * 2)) /
        100;

  return {
    windowSize,
    distinctQuestionCount: windowed.length,
    correctCount,
    wrongCount,
    accuracy,
  };
}
