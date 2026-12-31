/**
 * Pure, deterministic, AI-free Adaptive Practice question selector (T048.1–T048.4)
 * implementing Word v2.2 §42 difficulty distributions, strict publication &
 * authorization filtering, priority ranking, and shortage redistribution.
 *
 * Zero external imports, zero network/DB/AI calls, zero `Math.random()`.
 */

export type QuestionDifficulty = 'easy' | 'medium' | 'hard';
export type QuestionLifecycleStatus = 'draft' | 'published' | 'archived';

export type AdaptiveMasteryBand =
  'insufficient_data' | 'foundation' | 'review' | 'proficient' | 'mastered';

export type DifficultyRatios = Readonly<Record<QuestionDifficulty, number>>;
export type DifficultyCounts = Readonly<Record<QuestionDifficulty, number>>;

export type DifficultyDistribution =
  | {
      readonly mode: 'diagnostic';
      readonly band: 'insufficient_data';
      readonly ratios: null;
      readonly message: string;
    }
  | {
      readonly mode: 'adaptive';
      readonly band: Exclude<AdaptiveMasteryBand, 'insufficient_data'>;
      readonly ratios: DifficultyRatios;
      readonly message: null;
    };

export interface AdaptiveQuestionCandidate {
  readonly questionId: string;
  readonly questionVersionId: string;
  readonly difficulty: QuestionDifficulty;
  readonly status: QuestionLifecycleStatus;
  readonly authorized: boolean;
  readonly topicIds: readonly string[];
  readonly hasAttempted: boolean;
  readonly everWrong: boolean;
  readonly recentRepeatCount: number;
}

export type ExcludedQuestionReason = 'not_published' | 'unauthorized';

export interface ExcludedQuestionRecord {
  readonly questionId: string;
  readonly reason: ExcludedQuestionReason;
}

export interface AdaptiveSelectionInput {
  readonly masteryScore: number | null;
  readonly count: number;
  readonly targetTopicIds: readonly string[];
  readonly relatedTopicIds?: readonly string[];
  readonly maxRecentRepeats?: number;
  readonly candidates: readonly AdaptiveQuestionCandidate[];
}

export interface AdaptiveSelectionResult {
  readonly recommendedMode: 'diagnostic' | 'adaptive';
  readonly band: AdaptiveMasteryBand;
  readonly requestedCount: number;
  readonly targetCounts: DifficultyCounts;
  readonly actualCounts: DifficultyCounts;
  readonly selected: readonly AdaptiveQuestionCandidate[];
  readonly excluded: readonly ExcludedQuestionRecord[];
  readonly shortageAdjusted: boolean;
  readonly notice: string | null;
}

const DIAGNOSTIC_RATIOS: DifficultyRatios = {
  easy: 0.4,
  medium: 0.4,
  hard: 0.2,
};

const DIFFICULTY_LABELS_VI: Readonly<Record<QuestionDifficulty, string>> = {
  easy: 'cơ bản',
  medium: 'trung bình',
  hard: 'nâng cao',
};

const ADJACENT_FALLBACKS: Readonly<
  Record<QuestionDifficulty, readonly QuestionDifficulty[]>
> = {
  easy: ['medium', 'hard'],
  medium: ['easy', 'hard'],
  hard: ['medium', 'easy'],
};

const QUOTA_TIE_ORDER: readonly QuestionDifficulty[] = [
  'medium',
  'easy',
  'hard',
];

/**
 * Maps a topic's `masteryScore` to Word v2.2 §42 target difficulty ratios (T048.1):
 * - `null` (insufficient data) -> diagnostic test
 * - `0..39`  -> 80% easy, 20% medium, 0% hard
 * - `40..59` -> 50% easy, 50% medium, 0% hard
 * - `60..79` -> 20% easy, 60% medium, 20% hard
 * - `80..100` -> 0% easy, 30% medium, 70% hard
 */
export function getDifficultyDistribution(
  masteryScore: number | null,
): DifficultyDistribution {
  if (masteryScore === null) {
    return {
      mode: 'diagnostic',
      band: 'insufficient_data',
      ratios: null,
      message: 'Chưa đủ dữ liệu — chuyển sang bài kiểm tra chẩn đoán.',
    };
  }

  if (
    !Number.isFinite(masteryScore) ||
    masteryScore < 0 ||
    masteryScore > 100
  ) {
    throw new RangeError(
      'masteryScore must be null or a finite number in [0, 100].',
    );
  }

  if (masteryScore < 40) {
    return {
      mode: 'adaptive',
      band: 'foundation',
      ratios: { easy: 0.8, medium: 0.2, hard: 0 },
      message: null,
    };
  }

  if (masteryScore < 60) {
    return {
      mode: 'adaptive',
      band: 'review',
      ratios: { easy: 0.5, medium: 0.5, hard: 0 },
      message: null,
    };
  }

  if (masteryScore < 80) {
    return {
      mode: 'adaptive',
      band: 'proficient',
      ratios: { easy: 0.2, medium: 0.6, hard: 0.2 },
      message: null,
    };
  }

  return {
    mode: 'adaptive',
    band: 'mastered',
    ratios: { easy: 0, medium: 0.3, hard: 0.7 },
    message: null,
  };
}

function allocateQuotas(
  count: number,
  ratios: DifficultyRatios,
): Record<QuestionDifficulty, number> {
  const exact: Record<QuestionDifficulty, number> = {
    easy: count * ratios.easy,
    medium: count * ratios.medium,
    hard: count * ratios.hard,
  };
  const floors: Record<QuestionDifficulty, number> = {
    easy: Math.floor(exact.easy + 1e-9),
    medium: Math.floor(exact.medium + 1e-9),
    hard: Math.floor(exact.hard + 1e-9),
  };

  let remainder = count - (floors.easy + floors.medium + floors.hard);
  const byRemainder = [...QUOTA_TIE_ORDER].sort((a, b) => {
    const diff = exact[b] - floors[b] - (exact[a] - floors[a]);
    if (Math.abs(diff) > 1e-9) return diff;
    return QUOTA_TIE_ORDER.indexOf(a) - QUOTA_TIE_ORDER.indexOf(b);
  });

  let cursor = 0;
  while (remainder > 0) {
    const bucket = byRemainder[cursor % byRemainder.length];
    floors[bucket] += 1;
    remainder -= 1;
    cursor += 1;
  }

  return floors;
}

function topicRelevanceTier(
  candidate: AdaptiveQuestionCandidate,
  targetSet: ReadonlySet<string>,
  relatedSet: ReadonlySet<string>,
): number {
  if (candidate.topicIds.some((id) => targetSet.has(id))) return 0;
  if (candidate.topicIds.some((id) => relatedSet.has(id))) return 1;
  return 2;
}

function historyPriorityTier(candidate: AdaptiveQuestionCandidate): number {
  // Prioritize unseen questions (0) and previously missed questions (1) ahead of seen-correct (2).
  if (!candidate.hasAttempted) return 0;
  if (candidate.everWrong) return 1;
  return 2;
}

/**
 * Deterministically selects adaptive or diagnostic practice questions (T048.2–T048.3):
 * - Excludes every draft/archived or unauthorized question.
 * - Ranks candidates by repeat cap -> topic relevance -> unseen/everWrong -> recentRepeatCount -> questionId.
 * - Redistributes shortfalls across adjacent difficulties and returns a clear Vietnamese notice.
 */
export function selectAdaptiveQuestions(
  input: AdaptiveSelectionInput,
): AdaptiveSelectionResult {
  if (!Number.isInteger(input.count) || input.count <= 0) {
    throw new RangeError('count must be a positive integer.');
  }

  const distribution = getDifficultyDistribution(input.masteryScore);
  const ratios = distribution.ratios ?? DIAGNOSTIC_RATIOS;
  const targetCounts = allocateQuotas(input.count, ratios);

  const targetSet = new Set(input.targetTopicIds);
  const relatedSet = new Set(input.relatedTopicIds ?? []);
  const repeatCap = input.maxRecentRepeats ?? 2;

  const excluded: ExcludedQuestionRecord[] = [];
  const buckets: Record<QuestionDifficulty, AdaptiveQuestionCandidate[]> = {
    easy: [],
    medium: [],
    hard: [],
  };

  for (const candidate of input.candidates) {
    if (!candidate.authorized) {
      excluded.push({
        questionId: candidate.questionId,
        reason: 'unauthorized',
      });
      continue;
    }
    if (candidate.status !== 'published') {
      excluded.push({
        questionId: candidate.questionId,
        reason: 'not_published',
      });
      continue;
    }
    buckets[candidate.difficulty].push(candidate);
  }

  excluded.sort((a, b) =>
    a.questionId < b.questionId ? -1 : a.questionId > b.questionId ? 1 : 0,
  );

  const rankCandidate = (
    a: AdaptiveQuestionCandidate,
    b: AdaptiveQuestionCandidate,
  ): number => {
    const aOverCap = a.recentRepeatCount > repeatCap ? 1 : 0;
    const bOverCap = b.recentRepeatCount > repeatCap ? 1 : 0;
    if (aOverCap !== bOverCap) return aOverCap - bOverCap;

    const topicDiff =
      topicRelevanceTier(a, targetSet, relatedSet) -
      topicRelevanceTier(b, targetSet, relatedSet);
    if (topicDiff !== 0) return topicDiff;

    const histDiff = historyPriorityTier(a) - historyPriorityTier(b);
    if (histDiff !== 0) return histDiff;

    if (a.recentRepeatCount !== b.recentRepeatCount) {
      return a.recentRepeatCount - b.recentRepeatCount;
    }

    if (a.questionId < b.questionId) return -1;
    if (a.questionId > b.questionId) return 1;
    return 0;
  };

  buckets.easy.sort(rankCandidate);
  buckets.medium.sort(rankCandidate);
  buckets.hard.sort(rankCandidate);

  const picked: AdaptiveQuestionCandidate[] = [];
  const actualCounts: Record<QuestionDifficulty, number> = {
    easy: 0,
    medium: 0,
    hard: 0,
  };
  const deficits: { difficulty: QuestionDifficulty; missing: number }[] = [];

  for (const difficulty of ['easy', 'medium', 'hard'] as const) {
    const wanted = targetCounts[difficulty];
    const pool = buckets[difficulty];
    const take = Math.min(wanted, pool.length);
    for (let i = 0; i < take; i += 1) {
      picked.push(pool[i]);
    }
    buckets[difficulty] = pool.slice(take);
    actualCounts[difficulty] += take;

    if (take < wanted) {
      deficits.push({ difficulty, missing: wanted - take });
    }
  }

  // Redistribute shortfalls across adjacent difficulty buckets in deterministic order.
  for (const deficit of deficits) {
    let remaining = deficit.missing;
    for (const fallback of ADJACENT_FALLBACKS[deficit.difficulty]) {
      if (remaining <= 0) break;
      const pool = buckets[fallback];
      const take = Math.min(remaining, pool.length);
      for (let i = 0; i < take; i += 1) {
        picked.push(pool[i]);
      }
      buckets[fallback] = pool.slice(take);
      actualCounts[fallback] += take;
      remaining -= take;
    }
  }

  const shortageAdjusted = deficits.length > 0;
  let notice: string | null = distribution.message;

  if (shortageAdjusted) {
    const shortLabels = deficits
      .map((d) => `${DIFFICULTY_LABELS_VI[d.difficulty]} (thiếu ${d.missing})`)
      .join(', ');
    const adjustmentMsg =
      picked.length < input.count
        ? `Ngân hàng câu hỏi hiện không đủ ${input.count} câu (chỉ có ${picked.length} câu đủ điều kiện); đã điều chỉnh phân bố do thiếu mức ${shortLabels}.`
        : `Ngân hàng thiếu câu ở mức ${shortLabels}; đã tự động điều chỉnh phân bố thành ${actualCounts.easy} cơ bản, ${actualCounts.medium} trung bình, ${actualCounts.hard} nâng cao.`;
    notice = notice ? `${notice} ${adjustmentMsg}` : adjustmentMsg;
  }

  return {
    recommendedMode: distribution.mode,
    band: distribution.band,
    requestedCount: input.count,
    targetCounts,
    actualCounts,
    selected: picked,
    excluded,
    shortageAdjusted,
    notice,
  };
}
