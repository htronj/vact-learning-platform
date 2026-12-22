import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ExamRoomShell } from './exam-room-shell';
import { ExamSubmitDialog } from './exam-submit-dialog';
import { sampleExamAttempt } from './sample-exam';

describe('T033.6 exam submit confirmation dialog', () => {
  it('renders Nộp bài triggers in the active room without submitting immediately', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ExamRoomShell attempt={sampleExamAttempt} />
      </MemoryRouter>,
    );

    expect(html).toContain('Nộp bài');
    expect(html).not.toContain('Xác nhận nộp bài');
    expect(html).not.toContain('Đã chốt nộp bài');
  });

  it('warns about unanswered and flagged questions and prevents one-click accidental submit', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ExamRoomShell
          attempt={sampleExamAttempt}
          answers={{ 'q-01': 'q-01-b', 'q-02': 'q-02-b' }}
          markedIds={['q-02']}
          initialConfirmSubmitOpen
        />
      </MemoryRouter>,
    );

    expect(html).toContain('Xác nhận nộp bài');
    expect(html).toContain('Bạn còn 10 câu chưa trả lời.');
    expect(html).toContain('Câu chưa làm: #3, #4, #5, #6, #7, #8, #9, #10 và 2 câu khác.');
    expect(html).toContain('Đi tới câu chưa làm (#3)');
    expect(html).toContain('còn 1 câu đang đánh dấu cờ xem lại');
    expect(html).toContain('Quay lại làm tiếp');
    expect(html).toContain('Xác nhận nộp bài');
  });

  it('shows ready-to-submit message when all questions are answered', () => {
    const html = renderToStaticMarkup(
      <ExamSubmitDialog
        attemptTitle={sampleExamAttempt.title}
        progress={{
          answeredCount: 12,
          unansweredCount: 0,
          totalCount: 12,
          percent: 100,
        }}
        markedCount={0}
        unansweredOrders={[]}
        onCancel={() => {}}
        onConfirm={() => {}}
      />,
    );

    expect(html).toContain('Bạn đã hoàn thành toàn bộ 12 câu hỏi.');
    expect(html).not.toContain('chưa trả lời.');
    expect(html).toContain('Quay lại làm tiếp');
    expect(html).toContain('Xác nhận nộp bài');
  });

  it('renders a locked submitted summary without leaking answer keys or explanations', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ExamRoomShell
          attempt={sampleExamAttempt}
          answers={{ 'q-01': 'q-01-b', 'q-07': 'q-07-a' }}
          markedIds={['q-07']}
          initialSubmitted
        />
      </MemoryRouter>,
    );

    expect(html).toContain('Đã chốt nộp bài');
    expect(html).toContain('Bài làm của bạn đã được chốt và khóa chỉnh sửa.');
    expect(html).toContain('2/12');
    expect(html).toContain('Bỏ trống');
    expect(html).toContain('href="/exam"');
    expect(html).toContain('Làm lại đề mẫu');
    expect(html).not.toContain('correctOption');
    expect(html).not.toContain('Đáp án đúng');
  });
});
