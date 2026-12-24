import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import {
  ExamQuestionPalette,
  getPaletteCellMeta,
} from './exam-question-palette';
import { ExamRoomShell } from './exam-room-shell';
import { selectAnswer, toggleMarkedQuestion } from './exam-state';
import { sampleExamAttempt } from './sample-exam';

function extractPaletteCell(html: string, order: number): string {
  const match = html.match(
    new RegExp(
      `<button[^>]*data-question-order="${order}"[^>]*>[\\s\\S]*?<\\/button>`,
    ),
  );
  return match?.[0] ?? '';
}

describe('Exam question palette instant flag sync (T035.2)', () => {
  const firstQuestion = sampleExamAttempt.questions[0]!;
  const firstOption = firstQuestion.options[0]!;

  it('derives distinct status, classes, and accessible labels across flag and answer transitions', () => {
    expect(
      getPaletteCellMeta({
        order: 1,
        answered: false,
        marked: false,
        isCurrent: false,
      }),
    ).toEqual({
      status: 'unanswered',
      className: 'number exam-numeric unanswered',
      ariaLabel: 'Câu 1, chưa làm',
    });

    expect(
      getPaletteCellMeta({
        order: 1,
        answered: false,
        marked: true,
        isCurrent: true,
      }),
    ).toEqual({
      status: 'unanswered-marked',
      className: 'number exam-numeric unanswered marked',
      ariaLabel: 'Câu 1, chưa làm, đã đánh dấu, đang mở',
    });

    expect(
      getPaletteCellMeta({
        order: 1,
        answered: true,
        marked: true,
        isCurrent: false,
      }),
    ).toEqual({
      status: 'answered-marked',
      className: 'number exam-numeric answered marked',
      ariaLabel: 'Câu 1, đã làm, đã đánh dấu',
    });

    expect(
      getPaletteCellMeta({
        order: 1,
        answered: true,
        marked: false,
        isCurrent: false,
      }),
    ).toEqual({
      status: 'answered',
      className: 'number exam-numeric answered',
      ariaLabel: 'Câu 1, đã làm',
    });
  });

  it('updates palette flag icons, counts, and mobile toggle badge immediately when toggling mark and answer', () => {
    // 1. Initial unanswered & unmarked state
    const initialHtml = renderToStaticMarkup(
      <MemoryRouter>
        <ExamRoomShell
          attempt={sampleExamAttempt}
          currentOrder={firstQuestion.order}
          answers={{}}
          markedIds={[]}
        />
      </MemoryRouter>,
    );
    expect(initialHtml).toContain('data-palette-status="unanswered"');
    expect(initialHtml).not.toContain('number-flag');
    expect(initialHtml).not.toContain('data-palette-marked-count');
    expect(initialHtml).not.toContain('data-mobile-marked-count');

    // 2. Toggle flag ON while still unanswered
    const marked = toggleMarkedQuestion([], firstQuestion.id);
    const flaggedUnansweredHtml = renderToStaticMarkup(
      <MemoryRouter>
        <ExamRoomShell
          attempt={sampleExamAttempt}
          currentOrder={firstQuestion.order}
          answers={{}}
          markedIds={marked}
        />
      </MemoryRouter>,
    );
    const flaggedCell = extractPaletteCell(
      flaggedUnansweredHtml,
      firstQuestion.order,
    );
    expect(flaggedCell).toContain('data-palette-status="unanswered-marked"');
    expect(flaggedCell).toContain('number-flag');
    expect(flaggedCell).not.toContain('number-check');
    expect(flaggedUnansweredHtml).toContain('data-palette-marked-count="1"');
    expect(flaggedUnansweredHtml).toContain('data-mobile-marked-count="1"');
    expect(flaggedUnansweredHtml).toContain(
      'aria-label="Bảng câu, 1 câu đã đánh dấu"',
    );
    expect(flaggedUnansweredHtml).toContain('Đánh dấu (1)');

    // 3. Select answer while flagged -> shows BOTH check and flag symbols on that exact cell
    const answers = selectAnswer({}, firstQuestion.id, firstOption.id);
    const answeredFlaggedHtml = renderToStaticMarkup(
      <MemoryRouter>
        <ExamRoomShell
          attempt={sampleExamAttempt}
          currentOrder={firstQuestion.order}
          answers={answers}
          markedIds={marked}
        />
      </MemoryRouter>,
    );
    const answeredFlaggedCell = extractPaletteCell(
      answeredFlaggedHtml,
      firstQuestion.order,
    );
    expect(answeredFlaggedCell).toContain(
      'data-palette-status="answered-marked"',
    );
    expect(answeredFlaggedCell).toContain('number-check');
    expect(answeredFlaggedCell).toContain('number-flag');
    expect(answeredFlaggedHtml).toContain('Đã làm (1)');
    expect(answeredFlaggedHtml).toContain('Đánh dấu (1)');

    // 4. Toggle flag OFF while answered -> removes flag immediately, keeps answered check
    const unmarked = toggleMarkedQuestion(marked, firstQuestion.id);
    const answeredUnflaggedHtml = renderToStaticMarkup(
      <MemoryRouter>
        <ExamRoomShell
          attempt={sampleExamAttempt}
          currentOrder={firstQuestion.order}
          answers={answers}
          markedIds={unmarked}
        />
      </MemoryRouter>,
    );
    const unflaggedCell = extractPaletteCell(
      answeredUnflaggedHtml,
      firstQuestion.order,
    );
    expect(unflaggedCell).toContain('data-palette-status="answered"');
    expect(unflaggedCell).toContain('number-check');
    expect(unflaggedCell).not.toContain('number-flag');
    expect(answeredUnflaggedHtml).not.toContain('data-palette-marked-count');
    expect(answeredUnflaggedHtml).not.toContain('data-mobile-marked-count');
  });

  it('ignores unknown marked IDs and renders the flag counter inside modal palette mode', () => {
    const html = renderToStaticMarkup(
      <ExamQuestionPalette
        attempt={sampleExamAttempt}
        currentOrder={firstQuestion.order}
        answers={{}}
        markedIds={[firstQuestion.id, 'non-existent-question-id']}
        inModal={true}
        onSelectOrder={() => {}}
      />,
    );
    expect(html).toContain('Trạng thái bài làm');
    expect(html).toContain('data-palette-marked-count="1"');
    expect(html).toContain('Đánh dấu (1)');
  });

  it('reflects flag changes immediately in the marked palette filter', () => {
    const markedHtml = renderToStaticMarkup(
      <ExamQuestionPalette
        attempt={sampleExamAttempt}
        currentOrder={firstQuestion.order}
        answers={{}}
        markedIds={[firstQuestion.id]}
        initialFilter="marked"
        onSelectOrder={() => {}}
      />,
    );
    expect(markedHtml).toContain(`data-question-order="${firstQuestion.order}"`);
    expect(markedHtml).toContain('data-marked="true"');
    expect(markedHtml).toContain('data-answered="false"');

    const emptyMarkedHtml = renderToStaticMarkup(
      <ExamQuestionPalette
        attempt={sampleExamAttempt}
        currentOrder={firstQuestion.order}
        answers={{}}
        markedIds={[]}
        initialFilter="marked"
        onSelectOrder={() => {}}
      />,
    );
    expect(emptyMarkedHtml).toContain(
      'Không có câu hỏi nào thuộc bộ lọc đang chọn.',
    );
  });
});
