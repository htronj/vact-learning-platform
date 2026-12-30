import type { QuestionDifficulty } from '@vact/contracts';

type DifficultyDistribution =
  | { readonly mode: 'diagnostic' }
  | {
      readonly mode: 'practice';
      readonly percentages: Readonly<Record<QuestionDifficulty, number>>;
    };

/** Maps a mastery score to the §42 practice mix, with a diagnostic fallback. */
export function getDifficultyDistribution(
  mastery: number | null,
): DifficultyDistribution {
  if (mastery === null) return { mode: 'diagnostic' };
  if (!Number.isFinite(mastery) || mastery < 0 || mastery > 100) {
    throw new RangeError('Mastery must be between 0 and 100.');
  }

  if (mastery < 40) {
    return { mode: 'practice', percentages: { easy: 80, medium: 20, hard: 0 } };
  }
  if (mastery < 60) {
    return { mode: 'practice', percentages: { easy: 50, medium: 50, hard: 0 } };
  }
  if (mastery < 80) {
    return {
      mode: 'practice',
      percentages: { easy: 20, medium: 60, hard: 20 },
    };
  }
  return { mode: 'practice', percentages: { easy: 0, medium: 30, hard: 70 } };
}
