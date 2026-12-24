import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ExamRoomShell } from './exam-room-shell';
import {
  buildExamAnswerDrafts,
  clearAnswer,
  getQuestionMarkState,
  resolveExamMarkShortcut,
  selectAnswer,
  toggleMarkedQuestion,
} from './exam-state';
import { sampleExamAttempt } from './sample-exam';

describe('Independent question review mark toggle (T035.1)', () => {
  const firstQuestion = sampleExamAttempt.questions[0]!;
  const secondQuestion = sampleExamAttempt.questions[1]!;

  it('toggles is_marked on an unanswered question without marking it as answered', () => {
    const emptyAnswers = {};
    const marked = toggleMarkedQuestion([], firstQuestion.id);

    expect(
      getQuestionMarkState(firstQuestion, emptyAnswers, marked),
    ).toEqual({
      isAnswered: false,
      isMarked: true,
    });

    expect(
      buildExamAnswerDrafts(sampleExamAttempt.questions, emptyAnswers, marked),
    ).toEqual([
      {
        questionId: firstQuestion.id,
        selectedOptionId: null,
        isMarked: true,
      },
    ]);

    const unmarked = toggleMarkedQuestion(marked, firstQuestion.id);
    expect(
      getQuestionMarkState(firstQuestion, emptyAnswers, unmarked),
    ).toEqual({
      isAnswered: false,
      isMarked: false,
    });
    expect(
      buildExamAnswerDrafts(sampleExamAttempt.questions, emptyAnswers, unmarked),
    ).toEqual([]);
  });

  it('keeps is_marked and selectedOptionId completely independent on answered questions', () => {
    const optionA = firstQuestion.options[0]!.id;
    const optionB = secondQuestion.options[1]!.id;

    let answers = selectAnswer({}, firstQuestion.id, optionA);

    // Flagging an answered question keeps its chosen option and serializes both fields.
    let marked = toggleMarkedQuestion([], firstQuestion.id);
    expect(getQuestionMarkState(firstQuestion, answers, marked)).toEqual({
      isAnswered: true,
      isMarked: true,
    });
    expect(
      buildExamAnswerDrafts(sampleExamAttempt.questions, answers, marked),
    ).toEqual([
      {
        questionId: firstQuestion.id,
        selectedOptionId: optionA,
        isMarked: true,
      },
    ]);

    // Flagging secondQuestion BEFORE answering, then selecting optionB preserves is_marked.
    marked = toggleMarkedQuestion(marked, secondQuestion.id);
    answers = selectAnswer(answers, secondQuestion.id, optionB);
    expect(getQuestionMarkState(secondQuestion, answers, marked)).toEqual({
      isAnswered: true,
      isMarked: true,
    });

    // Unflagging an answered question preserves its selectedOptionId.
    marked = toggleMarkedQuestion(marked, secondQuestion.id);
    expect(getQuestionMarkState(secondQuestion, answers, marked)).toEqual({
      isAnswered: true,
      isMarked: false,
    });

    // Clearing the answer on a flagged question preserves is_marked.
    answers = clearAnswer(answers, firstQuestion.id);
    expect(getQuestionMarkState(firstQuestion, answers, marked)).toEqual({
      isAnswered: false,
      isMarked: true,
    });

    expect(
      buildExamAnswerDrafts(sampleExamAttempt.questions, answers, marked),
    ).toEqual([
      {
        questionId: firstQuestion.id,
        selectedOptionId: null,
        isMarked: true,
      },
      {
        questionId: secondQuestion.id,
        selectedOptionId: optionB,
        isMarked: false,
      },
    ]);
  });

  it('renders the mark button active on a flagged unanswered question while keeping 0 answered', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ExamRoomShell
          attempt={sampleExamAttempt}
          currentOrder={firstQuestion.order}
          answers={{}}
          markedIds={[firstQuestion.id]}
        />
      </MemoryRouter>,
    );

    expect(html).toContain('data-is-marked="true"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain(`Đã đánh dấu câu ${firstQuestion.order}`);
    expect(html).toContain('Đã đánh dấu');
    expect(html).toContain(`0/${sampleExamAttempt.questions.length} đã làm`);
    expect(html).not.toContain('aria-checked="true"');
  });

  it('disables the mark button when the attempt is locked', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ExamRoomShell
          attempt={sampleExamAttempt}
          currentOrder={firstQuestion.order}
          answers={{}}
          markedIds={[]}
          locked={true}
        />
      </MemoryRouter>,
    );

    expect(html).toContain('data-is-marked="false"');
    expect(html).toMatch(/class="button small exam-mark-btn"[^>]*disabled=""/);
  });

  it('resolves F shortcut safely without intercepting Ctrl+F, inputs, dialogs, or locked attempts', () => {
    expect(resolveExamMarkShortcut({ key: 'f' })).toBe(true);
    expect(resolveExamMarkShortcut({ key: 'F' })).toBe(true);
    expect(resolveExamMarkShortcut({ key: 'f', ctrlKey: true })).toBe(false);
    expect(resolveExamMarkShortcut({ key: 'f', metaKey: true })).toBe(false);
    expect(resolveExamMarkShortcut({ key: 'f', altKey: true })).toBe(false);
    expect(resolveExamMarkShortcut({ key: 'f', repeat: true })).toBe(false);
    expect(
      resolveExamMarkShortcut({ key: 'f', targetTagName: 'INPUT' }),
    ).toBe(false);
    expect(
      resolveExamMarkShortcut({ key: 'f', targetTagName: 'TEXTAREA' }),
    ).toBe(false);
    expect(
      resolveExamMarkShortcut({ key: 'f', targetTagName: 'SELECT' }),
    ).toBe(false);
    expect(
      resolveExamMarkShortcut({ key: 'f', targetEditable: true }),
    ).toBe(false);
    expect(
      resolveExamMarkShortcut({ key: 'f' }, { dialogOpen: true }),
    ).toBe(false);
    expect(resolveExamMarkShortcut({ key: 'f' }, { locked: true })).toBe(false);
  });
});
