import { evaluateTopicMastery } from '@vact/shared/mastery';
import { describe, expect, it } from 'vitest';

type AnswerEvent = {
  readonly attemptId: string;
  readonly questionId: string;
  readonly finalizedAt: string;
  readonly isBlank: boolean;
  readonly isCorrect: boolean;
  readonly topics: readonly {
    readonly topicId: string;
    readonly weight: number;
  }[];
};

type TopicAggregate = {
  totalWeight: number;
  correctWeight: number;
  blankWeight: number;
  attemptsCount: number;
  masteryScore: number | null;
  lastPracticedAt: string;
};

function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function applyAttemptIncrementally(
  state: Map<string, TopicAggregate>,
  seenAttempts: Set<string>,
  events: readonly AnswerEvent[],
): void {
  const attemptId = events[0]?.attemptId;
  if (!attemptId || seenAttempts.has(attemptId)) return;
  seenAttempts.add(attemptId);

  const perTopic = new Map<
    string,
    { total: number; correct: number; blank: number; ts: string }
  >();
  for (const event of events) {
    for (const topic of event.topics) {
      const current = perTopic.get(topic.topicId) ?? {
        total: 0,
        correct: 0,
        blank: 0,
        ts: event.finalizedAt,
      };
      if (event.isBlank) {
        current.blank = round4(current.blank + topic.weight);
      } else {
        current.total = round4(current.total + topic.weight);
        if (event.isCorrect) {
          current.correct = round4(current.correct + topic.weight);
        }
      }
      if (event.finalizedAt > current.ts) current.ts = event.finalizedAt;
      perTopic.set(topic.topicId, current);
    }
  }

  for (const [topicId, delta] of perTopic) {
    const prev = state.get(topicId);
    state.set(topicId, {
      totalWeight: round4((prev?.totalWeight ?? 0) + delta.total),
      correctWeight: round4((prev?.correctWeight ?? 0) + delta.correct),
      blankWeight: round4((prev?.blankWeight ?? 0) + delta.blank),
      attemptsCount: (prev?.attemptsCount ?? 0) + 1,
      masteryScore: prev?.masteryScore ?? null,
      lastPracticedAt:
        !prev || delta.ts > prev.lastPracticedAt
          ? delta.ts
          : prev.lastPracticedAt,
    });
  }
}

function rebuildTopicStatsFromEvents(
  events: readonly AnswerEvent[],
): Map<string, TopicAggregate> {
  const byAttempt = new Map<string, AnswerEvent[]>();
  for (const event of events) {
    const bucket = byAttempt.get(event.attemptId) ?? [];
    bucket.push(event);
    byAttempt.set(event.attemptId, bucket);
  }

  const rebuilt = new Map<string, TopicAggregate>();
  const seen = new Set<string>();
  for (const attemptEvents of byAttempt.values()) {
    applyAttemptIncrementally(rebuilt, seen, attemptEvents);
  }

  for (const [topicId, agg] of rebuilt) {
    const latestDistinct = new Map<
      string,
      { ts: string; isCorrect: boolean; weight: number }
    >();
    for (const event of events) {
      if (event.isBlank) continue;
      const link = event.topics.find((t) => t.topicId === topicId);
      if (!link) continue;
      const prev = latestDistinct.get(event.questionId);
      if (!prev || event.finalizedAt >= prev.ts) {
        latestDistinct.set(event.questionId, {
          ts: event.finalizedAt,
          isCorrect: event.isCorrect,
          weight: link.weight,
        });
      }
    }

    const sorted = [...latestDistinct.values()]
      .sort((a, b) => b.ts.localeCompare(a.ts))
      .slice(0, 20);
    const totalRecentWeight = sorted.reduce((sum, r) => sum + r.weight, 0);
    const correctRecentWeight = sorted
      .filter((r) => r.isCorrect)
      .reduce((sum, r) => sum + r.weight, 0);

    if (
      agg.totalWeight > 0 &&
      latestDistinct.size >= 10 &&
      totalRecentWeight > 0
    ) {
      const cumAcc = round2((agg.correctWeight * 100) / agg.totalWeight);
      const recAcc = round2((correctRecentWeight * 100) / totalRecentWeight);
      const evaluation = evaluateTopicMastery({
        distinctQuestionCount: latestDistinct.size,
        cumulativeAccuracy: cumAcc,
        recentAccuracy: recAcc,
      });
      agg.masteryScore =
        evaluation.status === 'sufficient' ? evaluation.masteryScore : null;
    } else {
      agg.masteryScore = null;
    }
  }

  return rebuilt;
}

describe('T045 Analytics idempotency and multi-topic rebuild parity', () => {
  it('never double-counts when the same attempt is submitted twice (T045.1)', () => {
    const events: AnswerEvent[] = [
      {
        attemptId: 'att-1',
        questionId: 'q-1',
        finalizedAt: '2026-12-30T10:00:00.000Z',
        isBlank: false,
        isCorrect: true,
        topics: [
          { topicId: 'topic-a', weight: 0.7 },
          { topicId: 'topic-b', weight: 0.3 },
        ],
      },
    ];

    const state = new Map<string, TopicAggregate>();
    const seen = new Set<string>();
    applyAttemptIncrementally(state, seen, events);
    applyAttemptIncrementally(state, seen, events);

    expect(state.get('topic-a')).toMatchObject({
      totalWeight: 0.7,
      correctWeight: 0.7,
      blankWeight: 0,
      attemptsCount: 1,
    });
    expect(state.get('topic-b')).toMatchObject({
      totalWeight: 0.3,
      correctWeight: 0.3,
      blankWeight: 0,
      attemptsCount: 1,
    });
  });

  it('rebuilds multi-topic 0.7/0.3 weights identically with blanks and >=10/<10 mastery thresholds (T045.3)', () => {
    const attempt1: AnswerEvent[] = Array.from({ length: 11 }, (_, idx) => {
      const n = idx + 1;
      const topics =
        n <= 5
          ? [
              { topicId: 'topic-a', weight: 0.7 },
              { topicId: 'topic-b', weight: 0.3 },
            ]
          : [{ topicId: 'topic-a', weight: 1.0 }];
      return {
        attemptId: 'att-1',
        questionId: `q-${n}`,
        finalizedAt: '2026-12-30T10:00:00.000Z',
        isBlank: n === 11,
        isCorrect: n <= 9,
        topics,
      };
    });

    const attempt2: AnswerEvent[] = [
      {
        attemptId: 'att-2',
        questionId: 'q-1',
        finalizedAt: '2026-12-31T10:00:00.000Z',
        isBlank: false,
        isCorrect: true,
        topics: [
          { topicId: 'topic-a', weight: 0.7 },
          { topicId: 'topic-b', weight: 0.3 },
        ],
      },
      {
        attemptId: 'att-2',
        questionId: 'q-2',
        finalizedAt: '2026-12-31T10:00:00.000Z',
        isBlank: true,
        isCorrect: false,
        topics: [
          { topicId: 'topic-a', weight: 0.7 },
          { topicId: 'topic-b', weight: 0.3 },
        ],
      },
    ];

    const incremental = new Map<string, TopicAggregate>();
    const seen = new Set<string>();
    applyAttemptIncrementally(incremental, seen, attempt1);
    applyAttemptIncrementally(incremental, seen, attempt2);

    const rebuilt = rebuildTopicStatsFromEvents([...attempt1, ...attempt2]);
    expect(rebuilt.get('topic-a')).toMatchObject({
      totalWeight: incremental.get('topic-a')?.totalWeight,
      correctWeight: incremental.get('topic-a')?.correctWeight,
      blankWeight: incremental.get('topic-a')?.blankWeight,
      attemptsCount: incremental.get('topic-a')?.attemptsCount,
      lastPracticedAt: incremental.get('topic-a')?.lastPracticedAt,
    });
    expect(rebuilt.get('topic-a')?.totalWeight).toBe(9.2);
    expect(rebuilt.get('topic-a')?.correctWeight).toBe(8.2);
    expect(rebuilt.get('topic-a')?.blankWeight).toBe(1.7);
    expect(rebuilt.get('topic-a')?.attemptsCount).toBe(2);
    expect(rebuilt.get('topic-a')?.masteryScore).toBe(88.77);

    expect(rebuilt.get('topic-b')).toMatchObject({
      totalWeight: incremental.get('topic-b')?.totalWeight,
      correctWeight: incremental.get('topic-b')?.correctWeight,
      blankWeight: incremental.get('topic-b')?.blankWeight,
      attemptsCount: incremental.get('topic-b')?.attemptsCount,
      lastPracticedAt: incremental.get('topic-b')?.lastPracticedAt,
    });
    expect(rebuilt.get('topic-b')?.totalWeight).toBe(1.8);
    expect(rebuilt.get('topic-b')?.correctWeight).toBe(1.8);
    expect(rebuilt.get('topic-b')?.blankWeight).toBe(0.3);
    expect(rebuilt.get('topic-b')?.attemptsCount).toBe(2);
    expect(rebuilt.get('topic-b')?.masteryScore).toBeNull();
  });
});
