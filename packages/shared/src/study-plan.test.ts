import { describe, expect, it } from 'vitest';
import {
  generateSevenDayStudyPlan,
  targetQuestionsForMinutes,
} from './study-plan';

describe('T049.2 Deterministic 7-day study plan generator', () => {
  it('generates a 7-day theory/practice/review/retest plan with readable Vietnamese reasons and unique slots', () => {
    const plan = generateSevenDayStudyPlan({
      startDate: '2026-12-31',
      referenceNowIso: '2026-12-31T08:00:00.000Z',
      dailyStudyMinutes: 45,
      targetScore: 950,
      topics: [
        {
          topicId: 't-weak',
          topicName: 'Hình học không gian',
          subjectCode: 'math',
          sortOrder: 2,
          masteryScore: 30,
          importanceScore: 90,
          lastPracticedAt: '2026-12-24T08:00:00.000Z',
        },
        {
          topicId: 't-mid',
          topicName: 'Đọc hiểu văn bản',
          subjectCode: 'vi',
          sortOrder: 1,
          masteryScore: 65,
          importanceScore: 70,
          lastPracticedAt: '2026-12-29T08:00:00.000Z',
        },
        {
          topicId: 't-diag',
          topicName: 'Tư duy logic',
          subjectCode: 'sci',
          sortOrder: 3,
          masteryScore: null,
          importanceScore: 60,
          lastPracticedAt: null,
        },
      ],
    });

    expect(plan.title).toContain('950');
    expect(plan.startDate).toBe('2026-12-31');
    expect(plan.endDate).toBe('2027-01-06');
    expect(plan.items).toHaveLength(7);

    const taskTypes = new Set(plan.items.map((item) => item.taskType));
    expect(taskTypes).toEqual(
      new Set(['theory', 'practice', 'review', 'retest']),
    );

    const slotKeys = new Set(
      plan.items.map(
        (item) => `${item.topicId}|${item.scheduledDate}|${item.taskType}`,
      ),
    );
    expect(slotKeys.size).toBe(plan.items.length);

    for (const item of plan.items) {
      expect(item.reason.trim().length).toBeGreaterThan(15);
    }

    expect(plan.items[0].topicId).toBe('t-weak');
    expect(plan.recommendations[2]).toMatchObject({
      topicId: 't-diag',
      recommendationType: 'diagnostic',
      priorityScore: null,
    });
    expect(plan.recommendations[2].reason).toContain('chẩn đoán');
  });

  it('handles 1 topic, 2 topics, 4+ topics (capped to top 3 focus), and all-null masteryScore', () => {
    const oneTopic = generateSevenDayStudyPlan({
      startDate: '2026-12-31',
      referenceNowIso: '2026-12-31T08:00:00.000Z',
      dailyStudyMinutes: 30,
      targetScore: null,
      topics: [
        {
          topicId: 't-only',
          topicName: 'Hàm số',
          subjectCode: 'math',
          sortOrder: 1,
          masteryScore: null,
          importanceScore: 80,
          lastPracticedAt: null,
        },
      ],
    });
    expect(oneTopic.items).toHaveLength(7);
    expect(new Set(oneTopic.items.map((i) => i.topicId))).toEqual(
      new Set(['t-only']),
    );
    expect(oneTopic.recommendations[0].recommendationType).toBe('diagnostic');

    const twoTopics = generateSevenDayStudyPlan({
      startDate: '2026-12-31',
      referenceNowIso: '2026-12-31T08:00:00.000Z',
      dailyStudyMinutes: 45,
      targetScore: 800,
      topics: [
        {
          topicId: 't-a',
          topicName: 'A',
          subjectCode: 'math',
          sortOrder: 1,
          masteryScore: 40,
          importanceScore: 80,
          lastPracticedAt: '2026-12-20T08:00:00.000Z',
        },
        {
          topicId: 't-b',
          topicName: 'B',
          subjectCode: 'vi',
          sortOrder: 2,
          masteryScore: 70,
          importanceScore: 60,
          lastPracticedAt: '2026-12-28T08:00:00.000Z',
        },
      ],
    });
    expect(twoTopics.items).toHaveLength(7);
    expect(new Set(twoTopics.items.map((i) => i.topicId))).toEqual(
      new Set(['t-a', 't-b']),
    );

    const fourTopics = generateSevenDayStudyPlan({
      startDate: '2026-12-31',
      referenceNowIso: '2026-12-31T08:00:00.000Z',
      dailyStudyMinutes: 60,
      targetScore: 1000,
      topics: [
        {
          topicId: 't-1',
          topicName: 'T1',
          subjectCode: 'math',
          sortOrder: 1,
          masteryScore: 20,
          importanceScore: 95,
          lastPracticedAt: '2026-12-10T08:00:00.000Z',
        },
        {
          topicId: 't-2',
          topicName: 'T2',
          subjectCode: 'vi',
          sortOrder: 2,
          masteryScore: 35,
          importanceScore: 85,
          lastPracticedAt: '2026-12-15T08:00:00.000Z',
        },
        {
          topicId: 't-3',
          topicName: 'T3',
          subjectCode: 'en',
          sortOrder: 3,
          masteryScore: 50,
          importanceScore: 75,
          lastPracticedAt: '2026-12-20T08:00:00.000Z',
        },
        {
          topicId: 't-4',
          topicName: 'T4',
          subjectCode: 'sci',
          sortOrder: 4,
          masteryScore: 95,
          importanceScore: 40,
          lastPracticedAt: '2026-12-31T07:00:00.000Z',
        },
      ],
    });
    expect(fourTopics.items).toHaveLength(7);
    expect(new Set(fourTopics.items.map((i) => i.topicId)).size).toBe(3);
    expect(fourTopics.items.some((i) => i.topicId === 't-4')).toBe(false);
    expect(fourTopics.recommendations).toHaveLength(4);

    const allNull = generateSevenDayStudyPlan({
      startDate: '2026-12-31',
      referenceNowIso: '2026-12-31T08:00:00.000Z',
      dailyStudyMinutes: 45,
      targetScore: null,
      topics: [
        {
          topicId: 't-n1',
          topicName: 'N1',
          subjectCode: 'math',
          sortOrder: 1,
          masteryScore: null,
          importanceScore: 90,
          lastPracticedAt: null,
        },
        {
          topicId: 't-n2',
          topicName: 'N2',
          subjectCode: 'vi',
          sortOrder: 2,
          masteryScore: null,
          importanceScore: 70,
          lastPracticedAt: null,
        },
      ],
    });
    expect(
      allNull.recommendations.every(
        (r) =>
          r.recommendationType === 'diagnostic' && r.priorityScore === null,
      ),
    ).toBe(true);
  });

  it('rejects invalid or rollover startDate and duplicate topicIds', () => {
    expect(() =>
      generateSevenDayStudyPlan({
        startDate: '2026-02-31',
        referenceNowIso: '2026-12-31T08:00:00.000Z',
        dailyStudyMinutes: 45,
        targetScore: null,
        topics: [],
      }),
    ).toThrow(RangeError);

    expect(() =>
      generateSevenDayStudyPlan({
        startDate: '31-12-2026',
        referenceNowIso: '2026-12-31T08:00:00.000Z',
        dailyStudyMinutes: 45,
        targetScore: null,
        topics: [],
      }),
    ).toThrow(RangeError);

    expect(() =>
      generateSevenDayStudyPlan({
        startDate: '2026-12-31',
        referenceNowIso: '2026-12-31T08:00:00.000Z',
        dailyStudyMinutes: 45,
        targetScore: null,
        topics: [
          {
            topicId: 'dup',
            topicName: 'A',
            subjectCode: 'math',
            sortOrder: 1,
            masteryScore: 50,
            importanceScore: 50,
            lastPracticedAt: null,
          },
          {
            topicId: 'dup',
            topicName: 'B',
            subjectCode: 'vi',
            sortOrder: 2,
            masteryScore: 40,
            importanceScore: 60,
            lastPracticedAt: null,
          },
        ],
      }),
    ).toThrow(RangeError);
  });

  it('scales target questions across all dailyStudyMinutes boundaries and handles empty topic lists', () => {
    expect(targetQuestionsForMinutes(null)).toBe(10);
    expect(targetQuestionsForMinutes(0)).toBe(10);
    expect(targetQuestionsForMinutes(-5)).toBe(10);
    expect(targetQuestionsForMinutes(15)).toBe(5);
    expect(targetQuestionsForMinutes(20)).toBe(5);
    expect(targetQuestionsForMinutes(21)).toBe(8);
    expect(targetQuestionsForMinutes(35)).toBe(8);
    expect(targetQuestionsForMinutes(36)).toBe(10);
    expect(targetQuestionsForMinutes(50)).toBe(10);
    expect(targetQuestionsForMinutes(51)).toBe(15);
    expect(targetQuestionsForMinutes(75)).toBe(15);
    expect(targetQuestionsForMinutes(76)).toBe(20);
    expect(targetQuestionsForMinutes(90)).toBe(20);

    const empty = generateSevenDayStudyPlan({
      startDate: '2026-12-31',
      referenceNowIso: '2026-12-31T08:00:00.000Z',
      dailyStudyMinutes: 30,
      targetScore: null,
      topics: [],
    });
    expect(empty.items).toEqual([]);
    expect(empty.recommendations).toEqual([]);
  });
});
