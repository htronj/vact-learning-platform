import type { GradedOutcome } from '../assessment/scoring';

interface TopicAccuracyEntry {
  readonly weight: number;
  readonly outcome: GradedOutcome;
}

// Topic weights are stored as numeric(5, 4). Accumulate exact integer units.
const weightScale = 10_000;

/** Returns a percentage for one topic, or null when it has no answered weight. */
export function calculateTopicAccuracy(
  entries: readonly TopicAccuracyEntry[],
): number | null {
  let totalWeight = 0;
  let correctWeight = 0;

  for (const { weight, outcome } of entries) {
    const units = Math.round(weight * weightScale);
    if (
      !Number.isInteger(units) ||
      units < 0 ||
      units > weightScale ||
      units / weightScale !== weight
    ) {
      throw new RangeError(
        'Topic weight must be between 0 and 1 with up to 4 decimal places.',
      );
    }
    if (outcome === 'blank') continue;

    totalWeight += units;
    if (outcome === 'correct') correctWeight += units;
  }

  return totalWeight === 0 ? null : (correctWeight * 100) / totalWeight;
}
