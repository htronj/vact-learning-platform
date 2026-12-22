import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ExamRoomPage } from './exam-room-page';
import { ExamRoomShell } from './exam-room-shell';
import { sampleExamAttempt } from './sample-exam';

describe('T033.1 ExamRoomShell and ExamRoomPage', () => {
  it('renders the two-region Focus Mode shell with question area and 4-section palette', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ExamRoomShell attempt={sampleExamAttempt} />
      </MemoryRouter>,
    );

    expect(html).toContain('Đề thi thử V-ACT mẫu 01');
    expect(html).toContain('150:00');
    expect(html).toContain('aria-label="Vùng câu hỏi"');
    expect(html).toContain('aria-label="Bảng câu hỏi"');
    expect(html).toContain('Tiếng Việt');
    expect(html).toContain('Tiếng Anh');
    expect(html).toContain('Toán học');
    expect(html).toContain('Tư duy khoa học');
    expect(html).toContain('Dữ kiện đọc hiểu · Câu 1–2');
    expect(html).toContain('Câu 1');
    expect(html).toContain('aria-current="step"');
    expect(html).toContain('palette-toggle');
  });

  it('keeps Exam Mode payload free of answer keys or explanations', () => {
    const serialized = JSON.stringify(sampleExamAttempt);
    expect(serialized).not.toContain('correctOption');
    expect(serialized).not.toContain('correct_option');
    expect(serialized).not.toContain('explanation');
  });

  it('opens /exam/sample and falls back cleanly for unknown attempt IDs', () => {
    const sampleHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/exam/sample']}>
        <Routes>
          <Route path="exam/:id" element={<ExamRoomPage demo={false} />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(sampleHtml).toContain('Đề thi thử V-ACT mẫu 01');
    expect(sampleHtml).toContain('Bảng câu hỏi');

    const missingHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/exam/unknown-id']}>
        <Routes>
          <Route path="exam/:id" element={<ExamRoomPage demo={false} />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(missingHtml).toContain('Không tìm thấy lượt làm bài');
    expect(missingHtml).toContain('href="/exam/sample"');
  });

  it('renders standalone questions without a stimulus card', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ExamRoomShell attempt={sampleExamAttempt} currentOrder={3} />
      </MemoryRouter>,
    );
    expect(html).toContain('Câu 3');
    expect(html).not.toContain('exam-stimulus-card');
  });

  it('renders a clear empty state when an attempt snapshot has no questions', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ExamRoomShell
          attempt={{ ...sampleExamAttempt, questions: [], groups: [] }}
        />
      </MemoryRouter>,
    );
    expect(html).toContain('Đề thi này chưa có câu hỏi để hiển thị.');
    expect(html).toContain('href="/exam"');
  });
});
