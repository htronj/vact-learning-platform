import { describe, expect, it } from 'vitest';
import {
  questionTopicAssignmentSchema,
  questionTopicAssignmentsSchema,
} from './question-topics';

const topicA = '00000000-0000-4000-8000-000000001001';
const topicB = '00000000-0000-4000-8000-000000001002';
const topicC = '00000000-0000-4000-8000-000000001003';

describe('T026.2 questionTopicAssignmentsSchema', () => {
  it('accepts valid single-topic and multi-topic weight combinations including float decimals', () => {
    expect(
      questionTopicAssignmentsSchema.parse([
        { topicId: topicA, weight: 1, isPrimary: true },
      ]),
    ).toHaveLength(1);

    expect(
      questionTopicAssignmentsSchema.parse([
        { topicId: topicA, weight: 0.7, isPrimary: true },
        { topicId: topicB, weight: 0.3, isPrimary: false },
      ]),
    ).toHaveLength(2);

    // 0.1 + 0.2 + 0.7 === 1.0000000000000002 in IEEE 754 floating point.
    expect(
      questionTopicAssignmentsSchema.safeParse([
        { topicId: topicA, weight: 0.1, isPrimary: false },
        { topicId: topicB, weight: 0.2, isPrimary: false },
        { topicId: topicC, weight: 0.7, isPrimary: true },
      ]).success,
    ).toBe(true);
  });

  it('rejects weights summing to anything other than 1', () => {
    const low = questionTopicAssignmentsSchema.safeParse([
      { topicId: topicA, weight: 0.7, isPrimary: true },
      { topicId: topicB, weight: 0.2, isPrimary: false },
    ]);
    expect(low.success).toBe(false);
    expect(low.error?.issues[0]?.message).toContain(
      'Tổng trọng số phải bằng 1',
    );

    const high = questionTopicAssignmentsSchema.safeParse([
      { topicId: topicA, weight: 0.7, isPrimary: true },
      { topicId: topicB, weight: 0.5, isPrimary: false },
    ]);
    expect(high.success).toBe(false);
    expect(high.error?.issues[0]?.message).toContain(
      'Tổng trọng số phải bằng 1',
    );

    const almost = questionTopicAssignmentsSchema.safeParse([
      { topicId: topicA, weight: 0.3333, isPrimary: true },
      { topicId: topicB, weight: 0.3333, isPrimary: false },
      { topicId: topicC, weight: 0.3333, isPrimary: false },
    ]);
    expect(almost.success).toBe(false);

    const nearOne = questionTopicAssignmentsSchema.safeParse([
      { topicId: topicA, weight: 0.9999995, isPrimary: true },
    ]);
    expect(nearOne.success).toBe(false);
    expect(nearOne.error?.issues[0]?.message).toBe(
      'Tổng trọng số phải bằng 1.',
    );
  });

  it('requires exactly one primary topic and forbids duplicate topics', () => {
    const zeroPrimary = questionTopicAssignmentsSchema.safeParse([
      { topicId: topicA, weight: 0.5, isPrimary: false },
      { topicId: topicB, weight: 0.5, isPrimary: false },
    ]);
    expect(zeroPrimary.success).toBe(false);
    expect(zeroPrimary.error?.issues[0]?.message).toContain(
      'đúng 1 chuyên đề chính',
    );

    const twoPrimary = questionTopicAssignmentsSchema.safeParse([
      { topicId: topicA, weight: 0.5, isPrimary: true },
      { topicId: topicB, weight: 0.5, isPrimary: true },
    ]);
    expect(twoPrimary.success).toBe(false);
    expect(twoPrimary.error?.issues[0]?.message).toContain(
      'Chỉ được chọn 1 chuyên đề chính',
    );

    const duplicate = questionTopicAssignmentsSchema.safeParse([
      { topicId: topicA, weight: 0.6, isPrimary: true },
      { topicId: topicA, weight: 0.4, isPrimary: false },
    ]);
    expect(duplicate.success).toBe(false);
    expect(duplicate.error?.issues[0]?.message).toContain('trùng chuyên đề');

    const uppercaseDuplicate = questionTopicAssignmentsSchema.safeParse([
      {
        topicId: '00000000-0000-4000-8000-00000000100a',
        weight: 0.6,
        isPrimary: true,
      },
      {
        topicId: '00000000-0000-4000-8000-00000000100A',
        weight: 0.4,
        isPrimary: false,
      },
    ]);
    expect(uppercaseDuplicate.success).toBe(false);
    expect(uppercaseDuplicate.error?.issues[0]?.message).toContain(
      'trùng chuyên đề',
    );
  });

  it('rejects out-of-range weights, wrong types, empty list, max cap, invalid UUIDs, and extra fields', () => {
    const empty = questionTopicAssignmentsSchema.safeParse([]);
    expect(empty.success).toBe(false);
    expect(empty.error?.issues).toHaveLength(1);

    const tenTopics = Array.from({ length: 10 }, (_, idx) => ({
      topicId: `00000000-0000-4000-8000-0000000020${String(idx).padStart(2, '0')}`,
      weight: 0.1,
      isPrimary: idx === 0,
    }));
    expect(questionTopicAssignmentsSchema.safeParse(tenTopics).success).toBe(
      true,
    );

    const elevenTopics = [
      ...tenTopics.map((item) => ({ ...item, weight: 0.09 })),
      {
        topicId: '00000000-0000-4000-8000-000000002099',
        weight: 0.1,
        isPrimary: false,
      },
    ];
    expect(questionTopicAssignmentsSchema.safeParse(elevenTopics).success).toBe(
      false,
    );

    expect(
      questionTopicAssignmentSchema.safeParse({
        topicId: topicA,
        weight: 1,
        isPrimary: 'yes',
      }).success,
    ).toBe(false);

    for (const badWeight of [0, -0.2, 1.2, Number.NaN, Infinity, '0.5']) {
      expect(
        questionTopicAssignmentSchema.safeParse({
          topicId: topicA,
          weight: badWeight,
          isPrimary: true,
        }).success,
      ).toBe(false);
    }

    expect(
      questionTopicAssignmentSchema.safeParse({
        topicId: 'not-a-uuid',
        weight: 1,
        isPrimary: true,
      }).success,
    ).toBe(false);

    expect(
      questionTopicAssignmentSchema.safeParse({
        topicId: topicA,
        weight: 1,
        isPrimary: true,
        extra: 'nope',
      }).success,
    ).toBe(false);
  });
});
