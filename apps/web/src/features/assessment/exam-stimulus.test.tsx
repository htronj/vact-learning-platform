import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ExamRoomShell } from './exam-room-shell';
import { sampleExamAttempt } from './sample-exam';

describe('T033.2 exam stimulus and LaTeX display', () => {
  it('renders grouped Math stimulus with LaTeX formulas, display equation, and shared figure', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ExamRoomShell attempt={sampleExamAttempt} currentOrder={7} />
      </MemoryRouter>,
    );

    expect(html).toContain('Dữ kiện hình học tọa độ Oxy · Câu 7–8');
    expect(html).toContain('Dùng chung cho 2 câu hỏi');
    expect(html).toContain('class="katex"');
    expect(html).toContain('math-display');
    expect(html).toContain('<figure class="exam-figure">');
    expect(html).toContain('Minh họa đường thẳng d đi qua điểm A(1; 2)');
    expect(html).toContain('Xem trên/dưới');
  });

  it('renders grouped Science stimulus with scrollable accessible data table', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ExamRoomShell attempt={sampleExamAttempt} currentOrder={10} />
      </MemoryRouter>,
    );

    expect(html).toContain('Bảng số liệu thí nghiệm · Câu 10–12');
    expect(html).toContain('exam-table-scroll');
    expect(html).toContain('<caption>Bảng 1: Kết quả luyện tập của nhóm trong 3 tuần</caption>');
    expect(html).toContain('scope="col"');
    expect(html).toContain('scope="row"');
    expect(html).toContain('81%');
  });

  it('renders standalone question with LaTeX in prompt and options without stimulus panel', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ExamRoomShell attempt={sampleExamAttempt} currentOrder={9} />
      </MemoryRouter>,
    );

    expect(html).not.toContain('exam-stimulus-card');
    expect(html).toContain('Câu 9');
    expect(html).toContain('class="katex"');
  });

  it('degrades malformed LaTeX safely without crashing the exam room', () => {
    const malformed = {
      ...sampleExamAttempt,
      questions: [
        {
          ...sampleExamAttempt.questions[8]!,
          prompt: 'Công thức lỗi $\\frac{1}{$',
        },
      ],
    };
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ExamRoomShell attempt={malformed} currentOrder={9} />
      </MemoryRouter>,
    );
    expect(html).toContain('math-error');
    expect(html).toContain('Công thức lỗi:');
  });

  it('escapes raw HTML and blocks unsafe LaTeX javascript links', () => {
    const hostile = {
      ...sampleExamAttempt,
      questions: [
        {
          ...sampleExamAttempt.questions[8]!,
          prompt: '<script>alert(1)</script> $\\href{javascript:alert(1)}{tap}$',
        },
      ],
    };
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ExamRoomShell attempt={hostile} currentOrder={9} />
      </MemoryRouter>,
    );
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('href="javascript:');
    expect(html).not.toContain('<a href="javascript:');
  });
});
