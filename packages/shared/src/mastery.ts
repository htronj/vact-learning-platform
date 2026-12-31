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
