import { describe, expect, it } from 'vitest';
import { shuffleQuestionsByGroup, type GroupableQuestion } from './shuffle';

interface FixtureQuestion extends GroupableQuestion {
  readonly id: string;
}

function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const mixedFixture: readonly FixtureQuestion[] = [
  { id: 's1', groupVersionId: null },
  { id: 'g1-q1', groupVersionId: 'gv-alpha' },
  { id: 'g1-q2', groupVersionId: 'gv-alpha' },
  { id: 's2', groupVersionId: undefined },
  { id: 'g2-q1', groupVersionId: 'gv-beta' },
  // Intentionally interleaved to verify coalescing into one contiguous block.
  { id: 'g3-q1', groupVersionId: 'gv-gamma' },
  { id: 'g2-q2', groupVersionId: 'gv-beta' },
  { id: 'g2-q3', groupVersionId: 'gv-beta' },
  { id: 's3', groupVersionId: null },
  { id: 'g3-q2', groupVersionId: 'gv-gamma' },
  { id: 'g3-q3', groupVersionId: 'gv-gamma' },
  { id: 'g3-q4', groupVersionId: 'gv-gamma' },
  { id: 's4', groupVersionId: '   ' },
];

const expectedGroups: ReadonlyArray<{
  readonly groupId: string;
  readonly orderedIds: readonly string[];
}> = [
  { groupId: 'gv-alpha', orderedIds: ['g1-q1', 'g1-q2'] },
  { groupId: 'gv-beta', orderedIds: ['g2-q1', 'g2-q2', 'g2-q3'] },
  {
    groupId: 'gv-gamma',
    orderedIds: ['g3-q1', 'g3-q2', 'g3-q3', 'g3-q4'],
  },
];

function assertAllGroupsContiguous(
  shuffled: readonly FixtureQuestion[],
  requireAuthoredOrder: boolean,
) {
  expect(shuffled).toHaveLength(mixedFixture.length);
  const ids = shuffled.map((item) => item.id);
  expect(new Set(ids).size).toBe(mixedFixture.length);
  expect([...ids].sort()).toEqual(mixedFixture.map((item) => item.id).sort());

  for (const { groupId, orderedIds } of expectedGroups) {
    const indices = shuffled
      .map((item, idx) => (item.groupVersionId === groupId ? idx : -1))
      .filter((idx) => idx >= 0);

    expect(indices).toHaveLength(orderedIds.length);
    const min = Math.min(...indices);
    const max = Math.max(...indices);
    expect(max - min + 1).toBe(orderedIds.length);

    if (requireAuthoredOrder) {
      const actualOrdered = indices.map((idx) => shuffled[idx]!.id);
      expect(actualOrdered).toEqual(orderedIds);
    }
  }
}

describe('T025.4 shuffleQuestionsByGroup', () => {
  it('keeps every group contiguous with no lost or duplicated items across 100 runs', () => {
    const originalIds = mixedFixture.map((item) => item.id);
    const distinctOrders = new Set<string>();
    const rng = createSeededRandom(20261226);

    for (let run = 0; run < 100; run += 1) {
      const shuffled = shuffleQuestionsByGroup(mixedFixture, { random: rng });
      assertAllGroupsContiguous(shuffled, true);
      distinctOrders.add(shuffled.map((item) => item.id).join(','));
    }

    // Input array must never be mutated.
    expect(mixedFixture.map((item) => item.id)).toEqual(originalIds);
    // Block order should genuinely vary across 100 runs.
    expect(distinctOrders.size).toBeGreaterThan(20);
  });

  it('keeps every group contiguous across 100 runs when shuffleWithinGroup is true', () => {
    const rng = createSeededRandom(424242);
    let sawPermutedGroup = false;

    for (let run = 0; run < 100; run += 1) {
      const shuffled = shuffleQuestionsByGroup(mixedFixture, {
        random: rng,
        shuffleWithinGroup: true,
      });
      assertAllGroupsContiguous(shuffled, false);

      const gammaOrder = shuffled
        .filter((item) => item.groupVersionId === 'gv-gamma')
        .map((item) => item.id)
        .join(',');
      if (gammaOrder !== 'g3-q1,g3-q2,g3-q3,g3-q4') {
        sawPermutedGroup = true;
      }
    }

    expect(sawPermutedGroup).toBe(true);
  });

  it('is deterministic for a given seeded PRNG and handles edge cases', () => {
    const runA = shuffleQuestionsByGroup(mixedFixture, {
      random: createSeededRandom(7),
    });
    const runB = shuffleQuestionsByGroup(mixedFixture, {
      random: createSeededRandom(7),
    });
    expect(runA).toEqual(runB);

    expect(shuffleQuestionsByGroup([])).toEqual([]);
    const single: FixtureQuestion[] = [{ id: 'only', groupVersionId: 'g1' }];
    const singleOut = shuffleQuestionsByGroup(single);
    expect(singleOut).toEqual(single);
    expect(singleOut).not.toBe(single);

    expect(() =>
      shuffleQuestionsByGroup(mixedFixture, { random: () => 1 }),
    ).toThrow(RangeError);
    expect(() =>
      shuffleQuestionsByGroup(mixedFixture, { random: () => -0.01 }),
    ).toThrow(RangeError);
    expect(() =>
      shuffleQuestionsByGroup(mixedFixture, { random: () => Number.NaN }),
    ).toThrow(RangeError);
    expect(() =>
      shuffleQuestionsByGroup(mixedFixture, {
        random: () => Number.POSITIVE_INFINITY,
      }),
    ).toThrow(RangeError);
    expect(() =>
      shuffleQuestionsByGroup(mixedFixture, {
        random: () => Number.NEGATIVE_INFINITY,
      }),
    ).toThrow(RangeError);

    const trimFixture: FixtureQuestion[] = [
      { id: 't1', groupVersionId: 'gv-trim' },
      { id: 'empty', groupVersionId: '' },
      { id: 't2', groupVersionId: '  gv-trim  ' },
    ];
    const trimmed = shuffleQuestionsByGroup(trimFixture, {
      random: createSeededRandom(11),
    });
    const t1Index = trimmed.findIndex((item) => item.id === 't1');
    const t2Index = trimmed.findIndex((item) => item.id === 't2');
    expect(Math.abs(t1Index - t2Index)).toBe(1);
    expect(trimmed).toHaveLength(3);
  });
});
