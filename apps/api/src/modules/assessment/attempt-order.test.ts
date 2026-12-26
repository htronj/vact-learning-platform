import { describe, expect, it } from 'vitest';
import {
  buildAttemptSnapshotOrder,
  type SnapshotOrderSectionInput,
} from './attempt-order';

function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

const sampleSections: SnapshotOrderSectionInput[] = [
  {
    sortOrder: 2,
    questions: [
      { examQuestionId: 'en-1', optionIds: ['e1a', 'e1b', 'e1c', 'e1d'] },
      {
        examQuestionId: 'en-g1',
        groupVersionId: 'grp-en',
        optionIds: ['eg1a', 'eg1b', 'eg1c', 'eg1d'],
      },
      {
        examQuestionId: 'en-g2',
        groupVersionId: 'grp-en',
        optionIds: ['eg2a', 'eg2b', 'eg2c', 'eg2d'],
      },
      { examQuestionId: 'en-2', optionIds: ['e2a', 'e2b', 'e2c', 'e2d'] },
    ],
  },
  {
    sortOrder: 1,
    questions: [
      { examQuestionId: 'vi-1', optionIds: ['v1a', 'v1b', 'v1c', 'v1d'] },
      {
        examQuestionId: 'vi-g1',
        groupVersionId: 'grp-vi',
        optionIds: ['vg1a', 'vg1b', 'vg1c', 'vg1d'],
      },
      {
        examQuestionId: 'vi-g2',
        groupVersionId: 'grp-vi',
        optionIds: ['vg2a', 'vg2b', 'vg2c', 'vg2d'],
      },
      {
        examQuestionId: 'vi-g3',
        groupVersionId: 'grp-vi',
        optionIds: ['vg3a', 'vg3b', 'vg3c', 'vg3d'],
      },
      { examQuestionId: 'vi-2', optionIds: ['v2a', 'v2b', 'v2c', 'v2d'] },
    ],
  },
];

describe('T032.3 buildAttemptSnapshotOrder', () => {
  it('preserves section order, keeps stimulus groups contiguous in authored order, and bijects all questions and options across 50 seeds', () => {
    const sawQuestionReorder = new Set<string>();
    const sawOptionReorder = new Set<string>();

    for (let seed = 1; seed <= 50; seed += 1) {
      const result = buildAttemptSnapshotOrder(sampleSections, {
        random: createSeededRandom(seed),
      });

      expect(result).toHaveLength(9);

      // Section 1 (vi) precedes Section 2 (en).
      const viIds = result.slice(0, 5).map((r) => r.exam_question_id);
      const enIds = result.slice(5, 9).map((r) => r.exam_question_id);
      expect([...viIds].sort()).toEqual([
        'vi-1',
        'vi-2',
        'vi-g1',
        'vi-g2',
        'vi-g3',
      ]);
      expect([...enIds].sort()).toEqual(['en-1', 'en-2', 'en-g1', 'en-g2']);

      // Shared-stimulus blocks remain contiguous in authored order.
      const viGroupStart = viIds.indexOf('vi-g1');
      expect(viIds.slice(viGroupStart, viGroupStart + 3)).toEqual([
        'vi-g1',
        'vi-g2',
        'vi-g3',
      ]);
      const enGroupStart = enIds.indexOf('en-g1');
      expect(enIds.slice(enGroupStart, enGroupStart + 2)).toEqual([
        'en-g1',
        'en-g2',
      ]);

      sawQuestionReorder.add(result.map((r) => r.exam_question_id).join(','));

      // Every option list is an exact permutation of original optionIds.
      for (const sec of sampleSections) {
        for (const q of sec.questions) {
          const entry = result.find(
            (r) => r.exam_question_id === q.examQuestionId,
          );
          expect(entry).toBeDefined();
          expect([...entry!.option_order].sort()).toEqual(
            [...q.optionIds].sort(),
          );
          if (q.examQuestionId === 'vi-1') {
            sawOptionReorder.add(entry!.option_order.join(','));
          }
        }
      }
    }

    expect(sawQuestionReorder.size).toBeGreaterThan(1);
    expect(sawOptionReorder.size).toBeGreaterThan(1);
  });

  it('is deterministic for a fixed PRNG seed and works with default CSPRNG', () => {
    const a = buildAttemptSnapshotOrder(sampleSections, {
      random: createSeededRandom(42),
    });
    const b = buildAttemptSnapshotOrder(sampleSections, {
      random: createSeededRandom(42),
    });
    expect(a).toEqual(b);

    const csprngResult = buildAttemptSnapshotOrder(sampleSections);
    expect(csprngResult).toHaveLength(9);
  });

  it('throws RangeError if random() returns out-of-range value', () => {
    expect(() =>
      buildAttemptSnapshotOrder(sampleSections, { random: () => 1 }),
    ).toThrow(RangeError);
  });
});
