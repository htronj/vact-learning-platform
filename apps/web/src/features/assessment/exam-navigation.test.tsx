import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ExamNavigationBar, ExamProgressStrip } from './exam-navigation-bar';
import { ExamRoomShell } from './exam-room-shell';
import {
  getAdjacentQuestionOrder,
  getExamProgress,
  getNextUnansweredOrder,
  resolveExamNavShortcut,
} from './exam-state';
import { sampleExamAttempt } from './sample-exam';

describe('T033.5 exam navigation and progress logic', () => {
  it('traverses the entire exam forward and backward without errors and clamps at bounds', () => {
    const { questions } = sampleExamAttempt;
    expect(getAdjacentQuestionOrder(questions, 1, 'prev')).toBeNull();

    let cursor: number | null = 1;
    const forward: number[] = [];
    while (cursor !== null) {
      forward.push(cursor);
      cursor = getAdjacentQuestionOrder(questions, cursor, 'next');
    }
    expect(forward).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(getAdjacentQuestionOrder(questions, 12, 'next')).toBeNull();

    cursor = 12;
    const backward: number[] = [];
    while (cursor !== null) {
      backward.push(cursor);
      cursor = getAdjacentQuestionOrder(questions, cursor, 'prev');
    }
    expect(backward).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
  });

  it('computes progress summary and finds the next unanswered question with wrap-around', () => {
    const { questions } = sampleExamAttempt;
    const allAnswered = Object.fromEntries(
      questions.map((q) => [q.id, q.options[0]!.id]),
    );
    expect(getExamProgress(questions, {})).toEqual({
      answeredCount: 0,
      unansweredCount: 12,
      totalCount: 12,
      percent: 0,
    });
    expect(getExamProgress(questions, allAnswered)).toEqual({
      answeredCount: 12,
      unansweredCount: 0,
      totalCount: 12,
      percent: 100,
    });
    expect(getNextUnansweredOrder(questions, allAnswered, 5)).toBeNull();

    // Leave only question 2 unanswered and check wrap-around from question 10.
    const almostAll = { ...allAnswered };
    delete almostAll[questions[1]!.id];
    expect(getNextUnansweredOrder(questions, almostAll, 10)).toBe(2);
    expect(getNextUnansweredOrder(questions, almostAll, 2)).toBeNull();
  });

  it('resolves [ / ] keyboard shortcuts safely and ignores dialogs, modifiers, and inputs', () => {
    expect(resolveExamNavShortcut({ key: '[' })).toBe('prev');
    expect(resolveExamNavShortcut({ key: ']' })).toBe('next');
    expect(resolveExamNavShortcut({ key: 'ArrowLeft', altKey: true })).toBeNull();
    expect(resolveExamNavShortcut({ key: '[', ctrlKey: true })).toBeNull();
    expect(resolveExamNavShortcut({ key: ']', targetTagName: 'INPUT' })).toBeNull();
    expect(resolveExamNavShortcut({ key: '[', targetEditable: true })).toBeNull();
    expect(resolveExamNavShortcut({ key: ']' }, { dialogOpen: true })).toBeNull();
  });
});

describe('T033.5 ExamProgressStrip and ExamNavigationBar rendering', () => {
  it('renders progress metrics and disables boundary buttons appropriately', () => {
    const firstHtml = renderToStaticMarkup(
      <MemoryRouter>
        <ExamRoomShell
          attempt={sampleExamAttempt}
          currentOrder={1}
          answers={{ 'q-01': 'q-01-b', 'q-02': 'q-02-b', 'q-03': 'q-03-a' }}
        />
      </MemoryRouter>,
    );
    expect(firstHtml).toContain('Đã làm 3/12 câu (25%)');
    expect(firstHtml).toContain('Đang ở câu 1/12 · Còn 9 câu chưa làm');
    expect(firstHtml).toContain('aria-label="Điều hướng câu hỏi"');
    expect(firstHtml).toContain('Câu chưa làm (#4)');
    expect(firstHtml).toMatch(/disabled=""[^>]*>.*Câu trước/);

    const lastHtml = renderToStaticMarkup(
      <MemoryRouter>
        <ExamRoomShell
          attempt={sampleExamAttempt}
          currentOrder={12}
          answers={{}}
        />
      </MemoryRouter>,
    );
    expect(lastHtml).toContain('Đang ở câu 12/12');
    expect(lastHtml).toMatch(/disabled=""[^>]*>Câu tiếp/);
  });

  it('hides the next-unanswered shortcut when all questions are answered', () => {
    const html = renderToStaticMarkup(
      <>
        <ExamProgressStrip
          currentOrder={6}
          progress={{
            answeredCount: 12,
            unansweredCount: 0,
            totalCount: 12,
            percent: 100,
          }}
        />
        <ExamNavigationBar
          previousOrder={5}
          nextOrder={7}
          nextUnansweredOrder={null}
          onSelectOrder={() => {}}
        />
      </>,
    );
    expect(html).toContain('Đã làm 12/12 câu (100%)');
    expect(html).not.toContain('Câu chưa làm');
  });
});
