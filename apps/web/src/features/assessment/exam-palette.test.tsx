import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ExamQuestionPalette } from './exam-question-palette';
import { ExamRoomShell } from './exam-room-shell';
import { toggleMarkedQuestion } from './exam-state';
import { sampleExamAttempt } from './sample-exam';

const q1 = sampleExamAttempt.questions[0]!;
const q7 = sampleExamAttempt.questions[6]!;
const q10 = sampleExamAttempt.questions[9]!;

describe('T033.4 question palette status symbols and filters', () => {
  it('toggles marked flags independently of answers', () => {
    const flagged = toggleMarkedQuestion([], q7.id);
    expect(flagged).toEqual([q7.id]);
    const both = toggleMarkedQuestion(flagged, q10.id);
    expect(both).toEqual([q7.id, q10.id]);
    expect(toggleMarkedQuestion(both, q7.id)).toEqual([q10.id]);
  });

  it('distinguishes answered, unanswered, and flagged questions with symbols and labels', () => {
    const answers = { [q1.id]: 'q-01-b', [q7.id]: 'q-07-a' };
    const markedIds = [q7.id, q10.id];

    const html = renderToStaticMarkup(
      <ExamQuestionPalette
        attempt={sampleExamAttempt}
        currentOrder={7}
        answers={answers}
        markedIds={markedIds}
        onSelectOrder={() => {}}
      />,
    );

    expect(html).toContain('2/12 đã làm');
    expect(html).toContain('Đã làm (2)');
    expect(html).toContain('Chưa làm (10)');
    expect(html).toContain('Đánh dấu (2)');
    expect(html).toContain('aria-label="Câu 1, đã làm"');
    expect(html).toContain('aria-label="Câu 2, chưa làm"');
    expect(html).toContain('aria-label="Câu 7, đã làm, đã đánh dấu, đang mở"');
    expect(html).toContain('aria-label="Câu 10, chưa làm, đã đánh dấu"');
    expect(html).toContain('class="number-check"');
    expect(html).toContain('class="number-flag"');
    expect(html).toContain('number exam-numeric unanswered');
  });

  it('filters to unanswered or marked questions cleanly', () => {
    const answers = { [q1.id]: 'q-01-b', [q7.id]: 'q-07-a' };
    const markedIds = [q7.id, q10.id];

    const markedOnly = renderToStaticMarkup(
      <ExamQuestionPalette
        attempt={sampleExamAttempt}
        currentOrder={7}
        answers={answers}
        markedIds={markedIds}
        initialFilter="marked"
        onSelectOrder={() => {}}
      />,
    );
    expect(markedOnly).toContain('Câu 7, đã làm, đã đánh dấu, đang mở');
    expect(markedOnly).toContain('Câu 10, chưa làm, đã đánh dấu');
    expect(markedOnly).not.toContain('Câu 1, đã làm');

    const unansweredOnly = renderToStaticMarkup(
      <ExamQuestionPalette
        attempt={sampleExamAttempt}
        currentOrder={2}
        answers={answers}
        markedIds={markedIds}
        initialFilter="unanswered"
        onSelectOrder={() => {}}
      />,
    );
    expect(unansweredOnly).toContain('Câu 2, chưa làm, đang mở');
    expect(unansweredOnly).not.toContain('Câu 1, đã làm');
  });

  it('reflects the marked button state on the active question in ExamRoomShell', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ExamRoomShell
          attempt={sampleExamAttempt}
          currentOrder={7}
          answers={{ [q7.id]: 'q-07-a' }}
          markedIds={[q7.id]}
        />
      </MemoryRouter>,
    );
    expect(html).toContain('Đã đánh dấu');
    expect(html).toContain('aria-pressed="true"');
  });

  it('renders 3-digit question numbers with stacked marker row without overlap', () => {
    const q120 = { ...q10, id: 'q-120', order: 120 };
    const html = renderToStaticMarkup(
      <ExamQuestionPalette
        attempt={{ ...sampleExamAttempt, questions: [q120] }}
        currentOrder={120}
        answers={{ 'q-120': q10.options[0]!.id }}
        markedIds={['q-120']}
        onSelectOrder={() => {}}
      />,
    );
    expect(html).toContain('aria-label="Câu 120, đã làm, đã đánh dấu, đang mở"');
    expect(html).toContain('class="number-markers"');
    expect(html).toContain('class="number-check"');
    expect(html).toContain('class="number-flag"');
  });
});
