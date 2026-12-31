import { describe, expect, it } from 'vitest';
import {
  DEFAULT_STUDY_TIME_ZONE,
  STUDY_TIME_BUDGET_TABLE,
  generateSevenDayStudyPlan,
  localDateForTimezone,
  resolveStudyTimeZone,
  studyBudgetForMinutes,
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

  it('T050.1/T050.2/T050.3 schedules by time budget, student time_zone midnight, and urgent exam_date', () => {
    expect(STUDY_TIME_BUDGET_TABLE).toHaveLength(5);
    expect(studyBudgetForMinutes(null)).toEqual({
      targetQuestionsPerTask: 10,
      maxTasksPerDay: 1,
    });
    expect(studyBudgetForMinutes(0)).toEqual({
      targetQuestionsPerTask: 10,
      maxTasksPerDay: 1,
    });
    expect(studyBudgetForMinutes(-5)).toEqual({
      targetQuestionsPerTask: 10,
      maxTasksPerDay: 1,
    });
    expect(studyBudgetForMinutes(20)).toEqual({
      targetQuestionsPerTask: 5,
      maxTasksPerDay: 1,
    });
    expect(studyBudgetForMinutes(21)).toEqual({
      targetQuestionsPerTask: 8,
      maxTasksPerDay: 1,
    });
    expect(studyBudgetForMinutes(35)).toEqual({
      targetQuestionsPerTask: 8,
      maxTasksPerDay: 1,
    });
    expect(studyBudgetForMinutes(36)).toEqual({
      targetQuestionsPerTask: 10,
      maxTasksPerDay: 1,
    });
    expect(studyBudgetForMinutes(50)).toEqual({
      targetQuestionsPerTask: 10,
      maxTasksPerDay: 1,
    });
    expect(studyBudgetForMinutes(51)).toEqual({
      targetQuestionsPerTask: 15,
      maxTasksPerDay: 2,
    });
    expect(studyBudgetForMinutes(75)).toEqual({
      targetQuestionsPerTask: 15,
      maxTasksPerDay: 2,
    });
    expect(studyBudgetForMinutes(76)).toEqual({
      targetQuestionsPerTask: 20,
      maxTasksPerDay: 2,
    });

    // Timezone rollover: 2026-12-31T18:30:00Z is already 2027-01-01 in Asia/Ho_Chi_Minh,
    // still 2026-12-31 in UTC and America/Los_Angeles.
    const instant = '2026-12-31T18:30:00.000Z';
    expect(localDateForTimezone(instant, 'Asia/Ho_Chi_Minh')).toBe(
      '2027-01-01',
    );
    expect(localDateForTimezone(instant, 'UTC')).toBe('2026-12-31');
    expect(localDateForTimezone(instant, 'America/Los_Angeles')).toBe(
      '2026-12-31',
    );
    expect(resolveStudyTimeZone(null)).toBe(DEFAULT_STUDY_TIME_ZONE);
    expect(resolveStudyTimeZone(undefined)).toBe(DEFAULT_STUDY_TIME_ZONE);
    expect(resolveStudyTimeZone('   ')).toBe(DEFAULT_STUDY_TIME_ZONE);
    expect(resolveStudyTimeZone(' America/Los_Angeles ')).toBe(
      'America/Los_Angeles',
    );
    expect(resolveStudyTimeZone('Invalid/Zone')).toBe(DEFAULT_STUDY_TIME_ZONE);
    expect(localDateForTimezone(instant, 'Invalid/Zone')).toBe('2027-01-01');

    const topics = [
      {
        topicId: 't-top',
        topicName: 'Hàm số',
        subjectCode: 'math',
        sortOrder: 1,
        masteryScore: 25,
        importanceScore: 95,
        lastPracticedAt: '2026-12-20T08:00:00.000Z',
      },
      {
        topicId: 't-second',
        topicName: 'Đọc hiểu',
        subjectCode: 'vi',
        sortOrder: 2,
        masteryScore: 55,
        importanceScore: 70,
        lastPracticedAt: '2026-12-28T08:00:00.000Z',
      },
    ];

    // Exam today (diffDays = 0 -> 1 sprint retest item for highest-priority topic).
    const sameDay = generateSevenDayStudyPlan({
      startDate: '2026-12-31',
      referenceNowIso: '2026-12-31T08:00:00.000Z',
      dailyStudyMinutes: 30,
      targetScore: 900,
      examDate: '2026-12-31',
      topics,
    });
    expect(sameDay.planDays).toBe(1);
    expect(sameDay.endDate).toBe('2026-12-31');
    expect(sameDay.items).toHaveLength(1);
    expect(sameDay.items[0].topicId).toBe('t-top');
    expect(sameDay.items[0].taskType).toBe('retest');

    // Urgent 3-day horizon keeps exact priority ordering and emits fewer items.
    const threeDays = generateSevenDayStudyPlan({
      startDate: '2026-12-31',
      referenceNowIso: '2026-12-31T08:00:00.000Z',
      dailyStudyMinutes: 30,
      targetScore: 900,
      examDate: '2027-01-02',
      topics,
    });
    expect(threeDays.planDays).toBe(3);
    expect(threeDays.endDate).toBe('2027-01-02');
    expect(threeDays.items).toHaveLength(3);
    expect(threeDays.items[0].topicId).toBe('t-top');
    expect(threeDays.items[2].topicId).toBe('t-second');

    // diffDays = 5 -> 6 days; diffDays = 6 -> full 7 days; invalid rollover ignored.
    const sixDays = generateSevenDayStudyPlan({
      startDate: '2026-12-31',
      referenceNowIso: '2026-12-31T08:00:00.000Z',
      dailyStudyMinutes: 30,
      targetScore: 900,
      examDate: '2027-01-05',
      topics,
    });
    expect(sixDays.planDays).toBe(6);
    expect(sixDays.items).toHaveLength(6);

    const sevenDays = generateSevenDayStudyPlan({
      startDate: '2026-12-31',
      referenceNowIso: '2026-12-31T08:00:00.000Z',
      dailyStudyMinutes: 30,
      targetScore: 900,
      examDate: '2027-01-06',
      topics,
    });
    expect(sevenDays.planDays).toBe(7);
    expect(sevenDays.items).toHaveLength(7);

    const rolloverExam = generateSevenDayStudyPlan({
      startDate: '2026-02-26',
      referenceNowIso: '2026-02-26T08:00:00.000Z',
      dailyStudyMinutes: 30,
      targetScore: 900,
      examDate: '2026-02-31',
      topics,
    });
    expect(rolloverExam.planDays).toBe(7);

    // Far future or past exam_date keeps full 7-day plan.
    const farFuture = generateSevenDayStudyPlan({
      startDate: '2026-12-31',
      referenceNowIso: '2026-12-31T08:00:00.000Z',
      dailyStudyMinutes: 45,
      targetScore: 900,
      examDate: '2027-05-09',
      topics,
    });
    expect(farFuture.planDays).toBe(7);
    expect(farFuture.items).toHaveLength(7);

    const pastExam = generateSevenDayStudyPlan({
      startDate: '2026-12-31',
      referenceNowIso: '2026-12-31T08:00:00.000Z',
      dailyStudyMinutes: 45,
      targetScore: 900,
      examDate: '2026-12-01',
      topics,
    });
    expect(pastExam.planDays).toBe(7);
    expect(pastExam.items).toHaveLength(7);
  });

  it('T051.2/T051.3/T051.4 removes improved weak topic from priority and never creates duplicate slots on regenerate', () => {
    const before = generateSevenDayStudyPlan({
      startDate: '2026-12-31',
      referenceNowIso: '2026-12-31T08:00:00.000Z',
      dailyStudyMinutes: 45,
      targetScore: 900,
      topics: [
        {
          topicId: 't-retest',
          topicName: 'Hình học',
          subjectCode: 'math',
          sortOrder: 1,
          masteryScore: 30,
          importanceScore: 90,
          lastPracticedAt: '2026-12-20T08:00:00.000Z',
        },
        {
          topicId: 't-other',
          topicName: 'Đọc hiểu',
          subjectCode: 'vi',
          sortOrder: 2,
          masteryScore: 45,
          importanceScore: 80,
          lastPracticedAt: '2026-12-22T08:00:00.000Z',
        },
      ],
    });
    expect(before.recommendations[0].topicId).toBe('t-retest');
    expect(before.recommendations[0].recommendationType).toBe('priority');

    // After retest boosts mastery from 30 -> 88 and updates lastPracticedAt,
    // the improved topic leaves the priority group.
    const after = generateSevenDayStudyPlan({
      startDate: '2026-12-31',
      referenceNowIso: '2026-12-31T08:00:00.000Z',
      dailyStudyMinutes: 45,
      targetScore: 900,
      topics: [
        {
          topicId: 't-retest',
          topicName: 'Hình học',
          subjectCode: 'math',
          sortOrder: 1,
          masteryScore: 88,
          importanceScore: 90,
          lastPracticedAt: '2026-12-31T07:50:00.000Z',
        },
        {
          topicId: 't-other',
          topicName: 'Đọc hiểu',
          subjectCode: 'vi',
          sortOrder: 2,
          masteryScore: 45,
          importanceScore: 80,
          lastPracticedAt: '2026-12-22T08:00:00.000Z',
        },
      ],
    });
    const retestRec = after.recommendations.find(
      (r) => r.topicId === 't-retest',
    );
    expect(retestRec?.recommendationType).toBe('maintain');
    expect(after.items).toHaveLength(7);
    expect(after.items[0].topicId).toBe('t-other');
    expect(new Set(before.items.map((i) => i.taskType))).toEqual(
      new Set(['theory', 'practice', 'review', 'retest']),
    );
    expect(new Set(after.items.map((i) => i.taskType))).toEqual(
      new Set(['theory', 'practice', 'review', 'retest']),
    );

    // Transition from diagnostic (null mastery) to scored topic once data arrives.
    const diagToScored = generateSevenDayStudyPlan({
      startDate: '2026-12-31',
      referenceNowIso: '2026-12-31T08:00:00.000Z',
      dailyStudyMinutes: 45,
      targetScore: 900,
      topics: [
        {
          topicId: 't-new',
          topicName: 'Logic',
          subjectCode: 'sci',
          sortOrder: 1,
          masteryScore: null,
          importanceScore: 80,
          lastPracticedAt: null,
        },
      ],
    });
    expect(diagToScored.recommendations[0].recommendationType).toBe(
      'diagnostic',
    );
    const scoredNow = generateSevenDayStudyPlan({
      startDate: '2026-12-31',
      referenceNowIso: '2026-12-31T08:00:00.000Z',
      dailyStudyMinutes: 45,
      targetScore: 900,
      topics: [
        {
          topicId: 't-new',
          topicName: 'Logic',
          subjectCode: 'sci',
          sortOrder: 1,
          masteryScore: 85,
          importanceScore: 80,
          lastPracticedAt: '2026-12-31T07:00:00.000Z',
        },
      ],
    });
    expect(scoredNow.recommendations[0].recommendationType).toBe('maintain');

    // Deterministic regeneration produces identical unique slots with zero duplicates.
    const secondRun = generateSevenDayStudyPlan({
      startDate: '2026-12-31',
      referenceNowIso: '2026-12-31T08:00:00.000Z',
      dailyStudyMinutes: 45,
      targetScore: 900,
      topics: [
        {
          topicId: 't-retest',
          topicName: 'Hình học',
          subjectCode: 'math',
          sortOrder: 1,
          masteryScore: 88,
          importanceScore: 90,
          lastPracticedAt: '2026-12-31T07:50:00.000Z',
        },
        {
          topicId: 't-other',
          topicName: 'Đọc hiểu',
          subjectCode: 'vi',
          sortOrder: 2,
          masteryScore: 45,
          importanceScore: 80,
          lastPracticedAt: '2026-12-22T08:00:00.000Z',
        },
      ],
    });
    expect(secondRun.items).toEqual(after.items);
    const keys = new Set(
      secondRun.items.map(
        (item) => `${item.topicId}|${item.scheduledDate}|${item.taskType}`,
      ),
    );
    expect(keys.size).toBe(secondRun.items.length);
  });
});
