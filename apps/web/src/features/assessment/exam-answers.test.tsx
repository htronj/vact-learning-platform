import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ExamQuestionOptions } from './exam-question-options';
import { ExamRoomShell } from './exam-room-shell';
import {
  clearAnswer,
  countAnsweredQuestions,
  removeEliminatedOption,
  selectAnswer,
  toggleEliminatedOption,
} from './exam-state';
import { sampleExamAttempt } from './sample-exam';

const q1 = sampleExamAttempt.questions[0]!;
const q2 = sampleExamAttempt.questions[1]!;

describe('T033.3 exam answer selection state', () => {
  it('selects, changes, preserves across questions, and clears answers', () => {
    let answers = selectAnswer({}, q1.id, 'q-01-a');
    expect(answers[q1.id]).toBe('q-01-a');
    expect(countAnsweredQuestions(sampleExamAttempt.questions, answers)).toBe(1);

    // Change option on the same question.
    answers = selectAnswer(answers, q1.id, 'q-01-b');
    expect(answers[q1.id]).toBe('q-01-b');

    // Answer another question and confirm q1 retains its updated choice.
    answers = selectAnswer(answers, q2.id, 'q-02-b');
    expect(answers[q1.id]).toBe('q-01-b');
    expect(answers[q2.id]).toBe('q-02-b');
    expect(countAnsweredQuestions(sampleExamAttempt.questions, answers)).toBe(2);

    // Clear q1 returns it to unanswered without affecting q2.
    answers = clearAnswer(answers, q1.id);
    expect(answers[q1.id]).toBeUndefined();
    expect(answers[q2.id]).toBe('q-02-b');
    expect(countAnsweredQuestions(sampleExamAttempt.questions, answers)).toBe(1);
  });

  it('toggles eliminated options and clears strikethrough when chosen', () => {
    let eliminated = toggleEliminatedOption({}, q1.id, 'q-01-a');
    expect(eliminated[q1.id]).toEqual(['q-01-a']);

    eliminated = toggleEliminatedOption(eliminated, q1.id, 'q-01-c');
    expect(eliminated[q1.id]).toEqual(['q-01-a', 'q-01-c']);

    eliminated = removeEliminatedOption(eliminated, q1.id, 'q-01-a');
    expect(eliminated[q1.id]).toEqual(['q-01-c']);

    eliminated = toggleEliminatedOption(eliminated, q1.id, 'q-01-c');
    expect(eliminated[q1.id]).toBeUndefined();
  });
});

describe('T033.3 ExamQuestionOptions and ExamRoomShell rendering', () => {
  it('renders radio group options reflecting the selected and eliminated state', () => {
    const html = renderToStaticMarkup(
      <ExamQuestionOptions
        question={q1}
        selectedOptionId="q-01-b"
        eliminatedOptionIds={['q-01-a']}
        onSelect={() => {}}
        onClear={() => {}}
        onToggleEliminate={() => {}}
      />,
    );

    expect(html).toContain('role="radiogroup"');
    expect(html).toContain('role="radio"');
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('aria-checked="true" tabindex="0"');
    expect(html).toContain('aria-checked="false" tabindex="-1"');
    expect(html).toContain('Đã chọn phương án B');
    expect(html).toContain('Bỏ chọn');
    expect(html).toContain('eliminated');
    expect(html).toContain('Bỏ gạch loại trừ phương án A');

    const emptyHtml = renderToStaticMarkup(
      <ExamQuestionOptions question={q1} onSelect={() => {}} />,
    );
    expect(emptyHtml).toContain('aria-checked="false" tabindex="0"');
    expect(emptyHtml).toContain('aria-checked="false" tabindex="-1"');
  });

  it('preserves selected answers per question when switching views in ExamRoomShell', () => {
    const answers = { [q1.id]: 'q-01-b', [q2.id]: 'q-02-b' };

    const htmlQ1 = renderToStaticMarkup(
      <MemoryRouter>
        <ExamRoomShell
          attempt={sampleExamAttempt}
          currentOrder={1}
          answers={answers}
        />
      </MemoryRouter>,
    );
    expect(htmlQ1).toContain('Đã chọn phương án B');

    const htmlQ3 = renderToStaticMarkup(
      <MemoryRouter>
        <ExamRoomShell
          attempt={sampleExamAttempt}
          currentOrder={3}
          answers={answers}
        />
      </MemoryRouter>,
    );
    expect(htmlQ3).toContain('Chưa chọn đáp án');

    const lockedHtml = renderToStaticMarkup(
      <MemoryRouter>
        <ExamRoomShell
          attempt={sampleExamAttempt}
          currentOrder={1}
          answers={answers}
          locked
        />
      </MemoryRouter>,
    );
    expect(lockedHtml).toContain('disabled=""');
    expect(lockedHtml).not.toContain('Bỏ chọn');
  });
});
