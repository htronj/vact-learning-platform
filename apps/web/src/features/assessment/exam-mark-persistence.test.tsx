import {
  saveAttemptAnswersBodySchema,
  type StudentAttemptPayload,
} from '@vact/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import {
  createAttemptAutosaveQueue,
  type AttemptAutosaveBatch,
} from './attempt-autosave-queue';
import { hydrateAttemptPayload } from './attempt-hydration';
import {
  buildAnswerChangeMutations,
  buildMarkChangeMutations,
} from './attempt-mutations';
import { ExamRoomShell } from './exam-room-shell';
import {
  clearAnswer,
  selectAnswer,
  toggleMarkedQuestion,
  type ExamAnswerMap,
} from './exam-state';

const attemptId = '00000000-0000-4000-8000-000000353001';
const aq1Id = '00000000-0000-4000-8000-000000353101';
const aq2Id = '00000000-0000-4000-8000-000000353102';
const opt1a = '00000000-0000-4000-8000-000000353201';
const opt1b = '00000000-0000-4000-8000-000000353202';
const opt2a = '00000000-0000-4000-8000-000000353301';

describe('T035.3 question flag persistence via autosave and reload hydration', () => {
  it('builds exact autosave mutations for flagging answered, flagging unanswered, unflagging, and answer edits on flagged items', () => {
    const baseAnswers: ExamAnswerMap = { [aq1Id]: opt1a };

    // 1. Flagging an answered question keeps selectedOptionId.
    const markAnswered = toggleMarkedQuestion([], aq1Id);
    expect(buildMarkChangeMutations([], markAnswered, baseAnswers)).toEqual([
      {
        attemptQuestionId: aq1Id,
        selectedOptionId: opt1a,
        isMarked: true,
      },
    ]);

    // 2. Flagging an unanswered question sends selectedOptionId: null.
    const markUnanswered = toggleMarkedQuestion(markAnswered, aq2Id);
    expect(
      buildMarkChangeMutations(markAnswered, markUnanswered, baseAnswers),
    ).toEqual([
      {
        attemptQuestionId: aq2Id,
        selectedOptionId: null,
        isMarked: true,
      },
    ]);

    // 3. Unflagging preserves selectedOptionId without clearing the answer.
    const unmarkAnswered = toggleMarkedQuestion(markUnanswered, aq1Id);
    expect(
      buildMarkChangeMutations(markUnanswered, unmarkAnswered, baseAnswers),
    ).toEqual([
      {
        attemptQuestionId: aq1Id,
        selectedOptionId: opt1a,
        isMarked: false,
      },
    ]);

    // 4. Changing and clearing an answer on a flagged question keeps isMarked: true.
    const changedAnswers = selectAnswer(baseAnswers, aq1Id, opt1b);
    expect(
      buildAnswerChangeMutations(baseAnswers, changedAnswers, markAnswered),
    ).toEqual([
      {
        attemptQuestionId: aq1Id,
        selectedOptionId: opt1b,
        isMarked: true,
      },
    ]);
    const clearedAnswers = clearAnswer(changedAnswers, aq1Id);
    expect(
      buildAnswerChangeMutations(changedAnswers, clearedAnswers, markAnswered),
    ).toEqual([
      {
        attemptQuestionId: aq1Id,
        selectedOptionId: null,
        isMarked: true,
      },
    ]);
  });

  it('persists question flags through autosave batches validated by contract and restores them on reload in header and palette', async () => {
    const savedState = new Map<
      string,
      { selectedOptionId: string | null; isMarked: boolean }
    >();
    const batches: AttemptAutosaveBatch[] = [];
    let revision = 0;

    const queue = createAttemptAutosaveQueue({
      attemptId,
      initialRevision: 0,
      debounceMs: 100,
      sendBatch: async (batch) => {
        const parsed = saveAttemptAnswersBodySchema.parse({
          expectedRevision: batch.expectedRevision,
          mutationId: batch.mutationId,
          items: batch.items,
        });
        batches.push(batch);
        revision += 1;
        for (const item of parsed.items) {
          savedState.set(item.attemptQuestionId, {
            selectedOptionId: item.selectedOptionId,
            isMarked: item.isMarked,
          });
        }
        return {
          status: 'saved',
          revision,
          serverNow: '2026-12-30T08:15:00.000Z',
        };
      },
    });

    // User answers Q1, flags Q1, and flags unanswered Q2.
    let answers: ExamAnswerMap = {};
    let markedIds: string[] = [];

    const nextAnswers = selectAnswer(answers, aq1Id, opt1a);
    for (const m of buildAnswerChangeMutations(
      answers,
      nextAnswers,
      markedIds,
    )) {
      queue.enqueue(m);
    }
    answers = nextAnswers;

    const nextMarked1 = toggleMarkedQuestion(markedIds, aq1Id);
    for (const m of buildMarkChangeMutations(markedIds, nextMarked1, answers)) {
      queue.enqueue(m);
    }
    markedIds = nextMarked1;

    const nextMarked2 = toggleMarkedQuestion(markedIds, aq2Id);
    for (const m of buildMarkChangeMutations(markedIds, nextMarked2, answers)) {
      queue.enqueue(m);
    }
    expect(nextMarked2).toEqual([aq1Id, aq2Id]);

    await queue.flushNow();
    queue.dispose();

    expect(batches).toHaveLength(1);
    expect(savedState.get(aq1Id)).toEqual({
      selectedOptionId: opt1a,
      isMarked: true,
    });
    expect(savedState.get(aq2Id)).toEqual({
      selectedOptionId: null,
      isMarked: true,
    });

    // Reload from server payload and verify both question header and palette render flags.
    const reloadedPayload: StudentAttemptPayload = {
      attemptId,
      examId: '00000000-0000-4000-8000-000000310001',
      examTitle: 'Đề thi thử giữ cờ V-ACT',
      examVersionId: '00000000-0000-4000-8000-000000310101',
      mode: 'EXAM',
      status: 'IN_PROGRESS',
      startedAt: '2026-12-30T08:00:00.000Z',
      expiresAt: '2026-12-30T09:30:00.000Z',
      serverNow: '2026-12-30T08:20:00.000Z',
      maxScore: 20,
      revision,
      questionCount: 2,
      questions: [
        {
          attemptQuestionId: aq1Id,
          sortOrder: 1,
          points: 10,
          subjectCode: 'vi',
          subjectName: 'Tiếng Việt',
          content: 'Câu 1 đã chọn và đánh dấu',
          difficulty: 'EASY',
          estimatedSeconds: 45,
          groupVersionId: null,
          groupTitle: null,
          groupContent: null,
          options: [
            { id: opt1a, content: 'A' },
            { id: opt1b, content: 'B' },
          ],
          selectedOptionId: savedState.get(aq1Id)?.selectedOptionId ?? null,
          isMarked: savedState.get(aq1Id)?.isMarked ?? false,
          timeSpentSeconds: 10,
          answeredAt: '2026-12-30T08:15:00.000Z',
        },
        {
          attemptQuestionId: aq2Id,
          sortOrder: 2,
          points: 10,
          subjectCode: 'math',
          subjectName: 'Toán học',
          content: 'Câu 2 chưa chọn nhưng đã đánh dấu',
          difficulty: 'MEDIUM',
          estimatedSeconds: 60,
          groupVersionId: null,
          groupTitle: null,
          groupContent: null,
          options: [{ id: opt2a, content: 'C' }],
          selectedOptionId: savedState.get(aq2Id)?.selectedOptionId ?? null,
          isMarked: savedState.get(aq2Id)?.isMarked ?? false,
          timeSpentSeconds: 0,
          answeredAt: null,
        },
      ],
    };

    const hydrated = hydrateAttemptPayload(reloadedPayload);
    expect(hydrated.initialAnswers).toEqual({ [aq1Id]: opt1a });
    expect(hydrated.initialMarkedIds).toEqual([aq1Id, aq2Id]);

    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ExamRoomShell
          attempt={hydrated.snapshot}
          answers={hydrated.initialAnswers}
          markedIds={hydrated.initialMarkedIds}
          currentOrder={1}
        />
      </MemoryRouter>,
    );
    expect(html).toContain('data-is-marked="true"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('data-mobile-marked-count="2"');
    expect(html).toContain('aria-checked="true"');
  });
});
