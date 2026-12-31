import { describe, expect, it } from 'vitest';
import {
  getDifficultyDistribution,
  selectAdaptiveQuestions,
  type AdaptiveQuestionCandidate,
  type QuestionDifficulty,
} from './adaptive-practice';

function makeCandidate(
  id: string,
  difficulty: QuestionDifficulty,
  overrides: Partial<AdaptiveQuestionCandidate> = {},
): AdaptiveQuestionCandidate {
  return {
    questionId: id,
    questionVersionId: `${id}-v1`,
    difficulty,
    status: 'published',
    authorized: true,
    topicIds: ['topic-target'],
    hasAttempted: false,
    everWrong: false,
    recentRepeatCount: 0,
    ...overrides,
  };
}

function buildFullBank(perDifficulty = 10): AdaptiveQuestionCandidate[] {
  const result: AdaptiveQuestionCandidate[] = [];
  for (const difficulty of ['easy', 'medium', 'hard'] as const) {
    for (let i = 1; i <= perDifficulty; i += 1) {
      result.push(
        makeCandidate(
          `${difficulty}-${String(i).padStart(2, '0')}`,
          difficulty,
        ),
      );
    }
  }
  return result;
}

describe('T048 Adaptive Practice difficulty distribution & question selector', () => {
  it('returns exact Word §42 difficulty ratios across all 5 mastery bands (T048.1)', () => {
    expect(getDifficultyDistribution(null)).toEqual({
      mode: 'diagnostic',
      band: 'insufficient_data',
      ratios: null,
      message: 'Chưa đủ dữ liệu — chuyển sang bài kiểm tra chẩn đoán.',
    });

    expect(getDifficultyDistribution(0)).toMatchObject({
      mode: 'adaptive',
      band: 'foundation',
      ratios: { easy: 0.8, medium: 0.2, hard: 0 },
    });
    expect(getDifficultyDistribution(39.99)).toMatchObject({
      band: 'foundation',
      ratios: { easy: 0.8, medium: 0.2, hard: 0 },
    });

    expect(getDifficultyDistribution(40)).toMatchObject({
      band: 'review',
      ratios: { easy: 0.5, medium: 0.5, hard: 0 },
    });
    expect(getDifficultyDistribution(59.99)).toMatchObject({
      band: 'review',
      ratios: { easy: 0.5, medium: 0.5, hard: 0 },
    });

    expect(getDifficultyDistribution(60)).toMatchObject({
      band: 'proficient',
      ratios: { easy: 0.2, medium: 0.6, hard: 0.2 },
    });
    expect(getDifficultyDistribution(79.99)).toMatchObject({
      band: 'proficient',
      ratios: { easy: 0.2, medium: 0.6, hard: 0.2 },
    });

    expect(getDifficultyDistribution(80)).toMatchObject({
      band: 'mastered',
      ratios: { easy: 0, medium: 0.3, hard: 0.7 },
    });
    expect(getDifficultyDistribution(100)).toMatchObject({
      band: 'mastered',
      ratios: { easy: 0, medium: 0.3, hard: 0.7 },
    });

    for (const bad of [-1, 101, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => getDifficultyDistribution(bad)).toThrow(RangeError);
    }
  });

  it('excludes draft/archived/unauthorized questions and prioritizes unseen, everWrong, target topic, and low repeats (T048.2)', () => {
    const candidates: AdaptiveQuestionCandidate[] = [
      makeCandidate('q-draft', 'easy', { status: 'draft' }),
      makeCandidate('q-archived', 'easy', { status: 'archived' }),
      makeCandidate('q-unauth', 'easy', { authorized: false }),
      makeCandidate('q-seen-correct', 'easy', {
        hasAttempted: true,
        everWrong: false,
        recentRepeatCount: 1,
      }),
      makeCandidate('q-over-repeat', 'easy', {
        hasAttempted: false,
        recentRepeatCount: 5,
      }),
      makeCandidate('q-related-unseen', 'easy', {
        topicIds: ['topic-related'],
        hasAttempted: false,
      }),
      makeCandidate('q-target-wrong', 'easy', {
        topicIds: ['topic-target'],
        hasAttempted: true,
        everWrong: true,
        recentRepeatCount: 1,
      }),
      makeCandidate('q-target-unseen', 'easy', {
        topicIds: ['topic-target'],
        hasAttempted: false,
      }),
      makeCandidate('q-med-1', 'medium'),
    ];

    const result = selectAdaptiveQuestions({
      masteryScore: 30,
      count: 5,
      targetTopicIds: ['topic-target'],
      relatedTopicIds: ['topic-related'],
      maxRecentRepeats: 2,
      candidates,
    });

    expect(result.excluded).toEqual([
      { questionId: 'q-archived', reason: 'not_published' },
      { questionId: 'q-draft', reason: 'not_published' },
      { questionId: 'q-unauth', reason: 'unauthorized' },
    ]);

    const selectedIds = result.selected.map((q) => q.questionId);
    expect(selectedIds).not.toContain('q-draft');
    expect(selectedIds).not.toContain('q-archived');
    expect(selectedIds).not.toContain('q-unauth');
    expect(selectedIds).toEqual([
      'q-target-unseen',
      'q-target-wrong',
      'q-seen-correct',
      'q-related-unseen',
      'q-med-1',
    ]);
  });

  it('redistributes difficulty shortfalls and returns a clear Vietnamese notice (T048.3)', () => {
    const candidates = [
      ...Array.from({ length: 6 }, (_, i) =>
        makeCandidate(`easy-${i + 1}`, 'easy'),
      ),
      ...Array.from({ length: 8 }, (_, i) =>
        makeCandidate(`med-${i + 1}`, 'medium'),
      ),
      makeCandidate('hard-1', 'hard'),
      makeCandidate('hard-2', 'hard'),
    ];

    const partialShortage = selectAdaptiveQuestions({
      masteryScore: 85,
      count: 10,
      targetTopicIds: ['topic-target'],
      candidates,
    });

    expect(partialShortage.shortageAdjusted).toBe(true);
    expect(partialShortage.targetCounts).toEqual({
      easy: 0,
      medium: 3,
      hard: 7,
    });
    expect(partialShortage.actualCounts).toEqual({
      easy: 0,
      medium: 8,
      hard: 2,
    });
    expect(partialShortage.selected).toHaveLength(10);
    expect(partialShortage.notice).toContain('nâng cao (thiếu 5)');
    expect(partialShortage.notice).toContain('8 trung bình, 2 nâng cao');

    const tinyBank = [
      makeCandidate('only-1', 'easy'),
      makeCandidate('only-2', 'medium'),
      makeCandidate('blocked-draft', 'hard', { status: 'draft' }),
    ];
    const totalShortage = selectAdaptiveQuestions({
      masteryScore: 65,
      count: 5,
      targetTopicIds: ['topic-target'],
      candidates: tinyBank,
    });

    expect(totalShortage.shortageAdjusted).toBe(true);
    expect(totalShortage.selected).toHaveLength(2);
    expect(totalShortage.notice).toContain('không đủ 5 câu');
    expect(totalShortage.notice).toContain('2 câu đủ điều kiện');
  });

  it('matches the complete expectation matrix deterministically across all 5 bands and input permutations (T048.4)', () => {
    const bank = [
      ...buildFullBank(10),
      makeCandidate('draft-leak', 'hard', { status: 'draft' }),
      makeCandidate('unauth-leak', 'medium', { authorized: false }),
    ];

    const cases: readonly {
      readonly masteryScore: number | null;
      readonly expectedMode: 'diagnostic' | 'adaptive';
      readonly expectedBand: string;
      readonly expectedCounts: { easy: number; medium: number; hard: number };
    }[] = [
      {
        masteryScore: null,
        expectedMode: 'diagnostic',
        expectedBand: 'insufficient_data',
        expectedCounts: { easy: 4, medium: 4, hard: 2 },
      },
      {
        masteryScore: 25,
        expectedMode: 'adaptive',
        expectedBand: 'foundation',
        expectedCounts: { easy: 8, medium: 2, hard: 0 },
      },
      {
        masteryScore: 50,
        expectedMode: 'adaptive',
        expectedBand: 'review',
        expectedCounts: { easy: 5, medium: 5, hard: 0 },
      },
      {
        masteryScore: 70,
        expectedMode: 'adaptive',
        expectedBand: 'proficient',
        expectedCounts: { easy: 2, medium: 6, hard: 2 },
      },
      {
        masteryScore: 90,
        expectedMode: 'adaptive',
        expectedBand: 'mastered',
        expectedCounts: { easy: 0, medium: 3, hard: 7 },
      },
    ];

    for (const row of cases) {
      const forward = selectAdaptiveQuestions({
        masteryScore: row.masteryScore,
        count: 10,
        targetTopicIds: ['topic-target'],
        candidates: bank,
      });
      const reversed = selectAdaptiveQuestions({
        masteryScore: row.masteryScore,
        count: 10,
        targetTopicIds: ['topic-target'],
        candidates: [...bank].reverse(),
      });

      expect(forward).toEqual(reversed);
      expect(forward.recommendedMode).toBe(row.expectedMode);
      expect(forward.band).toBe(row.expectedBand);
      expect(forward.targetCounts).toEqual(row.expectedCounts);
      expect(forward.actualCounts).toEqual(row.expectedCounts);
      expect(forward.shortageAdjusted).toBe(false);
      expect(forward.excluded).toEqual([
        { questionId: 'draft-leak', reason: 'not_published' },
        { questionId: 'unauth-leak', reason: 'unauthorized' },
      ]);
      expect(forward.selected).toHaveLength(10);
    }
  });
});
