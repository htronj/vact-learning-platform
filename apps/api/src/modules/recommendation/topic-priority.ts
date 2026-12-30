interface TopicPriorityInputs {
  readonly mastery: number;
  readonly importance: number;
  readonly reviewNeed: number;
}

/** Calculates the priority from three signals already normalized to 0–100. */
export function calculateTopicPriority({
  mastery,
  importance,
  reviewNeed,
}: TopicPriorityInputs): number {
  for (const score of [mastery, importance, reviewNeed]) {
    if (!Number.isFinite(score) || score < 0 || score > 100) {
      throw new RangeError('Topic priority inputs must be between 0 and 100.');
    }
  }

  return (5 * (100 - mastery) + 3 * importance + 2 * reviewNeed) / 10;
}
