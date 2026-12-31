import type { GradedOutcome } from '../assessment/scoring';

export interface SubjectAccuracyItem {
  readonly subjectCode: string;
  readonly outcome: GradedOutcome;
  readonly awardedPoints: number;
  readonly maxPoints: number;
}

export interface ExpectedAttemptTotals {
  readonly rawScore: number;
  readonly maxScore: number;
  readonly correctCount: number;
  readonly wrongCount: number;
  readonly blankCount: number;
}

export interface SubjectAccuracySection {
  readonly subjectCode: string;
  readonly totalAnswered: number;
  readonly totalCorrect: number;
  readonly totalWrong: number;
  readonly totalBlank: number;
  readonly accuracy: number | null;
  readonly rawScore: number;
  readonly maxScore: number;
}

export interface SubjectReconciliation {
  readonly sections: readonly SubjectAccuracySection[];
  readonly totalAnswered: number;
  readonly totalCorrect: number;
  readonly totalWrong: number;
  readonly totalBlank: number;
  readonly accuracy: number | null;
  readonly rawScore: number;
  readonly maxScore: number;
  readonly matchesExpected: boolean;
}

function toHundredths(value: number, label: string): number {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${label} must be a finite non-negative number.`);
  }
  const rounded = Math.round(value * 100);
  if (
    !Number.isSafeInteger(rounded) ||
    rounded < 0 ||
    rounded / 100 !== value
  ) {
    throw new RangeError(
      `${label} must have at most 2 decimal places: ${value}`,
    );
  }
  return rounded;
}

/**
 * Exact non-negative half-away-from-zero percentage rounded to 2 decimals,
 * matching PostgreSQL `round((correct::numeric * 100) / answered, 2)` for
 * safe integer input ranges (answered <= 5e11).
 * Returns `null` when `answered === 0` ("chưa đủ dữ liệu" instead of 0%).
 */
function calculateRoundedAccuracy(
  correct: number,
  answered: number,
): number | null {
  if (answered === 0) return null;
  const scaled = Math.floor((correct * 20_000 + answered) / (answered * 2));
  return scaled / 100;
}

/**
 * Aggregates per-subject accuracy, blank counts, and point totals using exact
 * integer-scaled hundredths, optionally reconciling against an attempt's
 * expected score summary.
 */
export function reconcileSubjectAccuracy(
  items: readonly SubjectAccuracyItem[],
  expected?: ExpectedAttemptTotals,
): SubjectReconciliation {
  const buckets = new Map<
    string,
    {
      totalCorrect: number;
      totalWrong: number;
      totalBlank: number;
      rawHundredths: number;
      maxHundredths: number;
    }
  >();

  for (const item of items) {
    const awarded = toHundredths(item.awardedPoints, 'awardedPoints');
    const max = toHundredths(item.maxPoints, 'maxPoints');
    if (awarded > max) {
      throw new RangeError('awardedPoints cannot exceed maxPoints.');
    }
    if (item.outcome !== 'correct' && awarded > 0) {
      throw new RangeError('Only correct items may carry awardedPoints > 0.');
    }

    let bucket = buckets.get(item.subjectCode);
    if (!bucket) {
      bucket = {
        totalCorrect: 0,
        totalWrong: 0,
        totalBlank: 0,
        rawHundredths: 0,
        maxHundredths: 0,
      };
      buckets.set(item.subjectCode, bucket);
    }

    bucket.rawHundredths += awarded;
    bucket.maxHundredths += max;

    if (item.outcome === 'correct') {
      bucket.totalCorrect += 1;
    } else if (item.outcome === 'wrong') {
      bucket.totalWrong += 1;
    } else {
      bucket.totalBlank += 1;
    }
  }

  let sumAnswered = 0;
  let sumCorrect = 0;
  let sumWrong = 0;
  let sumBlank = 0;
  let sumRawHundredths = 0;
  let sumMaxHundredths = 0;

  const sections: SubjectAccuracySection[] = [...buckets.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([subjectCode, bucket]) => {
      const totalAnswered = bucket.totalCorrect + bucket.totalWrong;
      sumAnswered += totalAnswered;
      sumCorrect += bucket.totalCorrect;
      sumWrong += bucket.totalWrong;
      sumBlank += bucket.totalBlank;
      sumRawHundredths += bucket.rawHundredths;
      sumMaxHundredths += bucket.maxHundredths;

      return {
        subjectCode,
        totalAnswered,
        totalCorrect: bucket.totalCorrect,
        totalWrong: bucket.totalWrong,
        totalBlank: bucket.totalBlank,
        accuracy: calculateRoundedAccuracy(bucket.totalCorrect, totalAnswered),
        rawScore: bucket.rawHundredths / 100,
        maxScore: bucket.maxHundredths / 100,
      };
    });

  const matchesExpected = expected
    ? sumRawHundredths ===
        toHundredths(expected.rawScore, 'expected.rawScore') &&
      sumMaxHundredths ===
        toHundredths(expected.maxScore, 'expected.maxScore') &&
      sumCorrect === expected.correctCount &&
      sumWrong === expected.wrongCount &&
      sumBlank === expected.blankCount
    : sumCorrect + sumWrong === sumAnswered &&
      sumAnswered + sumBlank === items.length;

  return {
    sections,
    totalAnswered: sumAnswered,
    totalCorrect: sumCorrect,
    totalWrong: sumWrong,
    totalBlank: sumBlank,
    accuracy: calculateRoundedAccuracy(sumCorrect, sumAnswered),
    rawScore: sumRawHundredths / 100,
    maxScore: sumMaxHundredths / 100,
    matchesExpected,
  };
}
