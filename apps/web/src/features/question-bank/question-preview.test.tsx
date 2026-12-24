import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  QuestionPreview,
  type QuestionPreviewProps,
} from './question-preview';
import { sampleTeacherQuestionPreview } from './question-preview-fixtures';
import { QuestionPreviewImage } from './question-preview-image';
import { isSafePreviewImageUrl } from './question-preview-types';

describe('QuestionPreview component (T027.2)', () => {
  it('renders shared stimulus, image, LaTeX, options, hint, and solution in teacher mode', () => {
    const html = renderToStaticMarkup(
      <QuestionPreview
        question={sampleTeacherQuestionPreview.question}
        audience="teacher"
        teacherSolution={sampleTeacherQuestionPreview.solution}
      />,
    );

    expect(html).toContain('data-preview-audience="teacher"');
    expect(html).toContain('data-preview-mode="teacher"');
    expect(html).toContain('class="question-grid"');
    expect(html).toContain('exam-question-card');
    expect(html).toContain('exam-option-key');
    expect(html).toMatch(/referrerpolicy="no-referrer"/i);
    expect(html).toContain('Dữ kiện chung: Mô hình tăng trưởng theo thời gian');
    expect(html).toContain('Bảng giá trị mẫu');
    expect(html).toContain('katex');
    expect(html).toContain('src="/vact-score-trend.svg"');
    expect(html).toContain('data-correct-option="true"');
    expect(html).toContain('Đáp án đúng');
    expect(html).toContain('data-teacher-solution="true"');
    expect(html).toContain('Phương án B');
    expect(html).toContain('Gợi ý làm bài');
    expect(html).toContain('Lời giải chi tiết');
    expect(html).toContain('Newton-Leibniz');
  });

  it('hides answer key, hint, and solution when teacher switches to exam room view', () => {
    const html = renderToStaticMarkup(
      <QuestionPreview
        question={sampleTeacherQuestionPreview.question}
        audience="teacher"
        teacherSolution={sampleTeacherQuestionPreview.solution}
        initialViewMode="student"
      />,
    );

    expect(html).toContain('data-preview-mode="student"');
    expect(html).toContain('góc nhìn phòng thi của học sinh');
    expect(html).not.toContain('data-teacher-solution="true"');
    expect(html).not.toContain('data-correct-option="true"');
    expect(html).not.toContain('Lời giải chi tiết');
    expect(html).not.toContain('Newton-Leibniz');
  });

  it('never leaks teacher solution or toggle when audience is student', () => {
    const runtimeLeakyProps = {
      question: sampleTeacherQuestionPreview.question,
      audience: 'student' as const,
      teacherSolution: sampleTeacherQuestionPreview.solution,
      initialViewMode: 'teacher' as const,
    };
    const html = renderToStaticMarkup(
      <QuestionPreview
        {...(runtimeLeakyProps as unknown as QuestionPreviewProps)}
      />,
    );

    expect(html).toContain('data-preview-audience="student"');
    expect(html).toContain('data-preview-mode="student"');
    expect(html).not.toContain('Góc nhìn giáo viên');
    expect(html).not.toContain('data-teacher-solution="true"');
    expect(html).not.toContain('data-correct-option="true"');
    expect(html).not.toContain('Newton-Leibniz');
  });

  it('shows an accessible broken-image fallback without leaking signed query tokens', () => {
    const html = renderToStaticMarkup(
      <QuestionPreview
        question={{
          ...sampleTeacherQuestionPreview.question,
          image: {
            src: 'https://storage.example.com/question-images/q68.png?token=secret-signed-token',
            alt: 'Hình vẽ tam giác vuông ABC',
            caption: 'Hình minh họa câu 68',
          },
        }}
        audience="teacher"
        teacherSolution={sampleTeacherQuestionPreview.solution}
        initialImageFailed={true}
      />,
    );

    expect(html).toContain('data-image-fallback="true"');
    expect(html).toContain('Không tải được ảnh minh họa');
    expect(html).toContain('Hình vẽ tam giác vuông ABC');
    expect(html).toContain('Thử tải lại ảnh');
    expect(html).not.toContain('secret-signed-token');
    expect(html).not.toContain('<img');
  });

  it('blocks unsafe image URL schemes, SVG data URIs, and http URLs, and disables retry for blocked URLs', () => {
    expect(isSafePreviewImageUrl('/vact-score-trend.svg')).toBe(true);
    expect(
      isSafePreviewImageUrl('https://storage.example.com/question-images/q1.png'),
    ).toBe(true);
    expect(
      isSafePreviewImageUrl('data:image/png;base64,iVBORw0KGgo='),
    ).toBe(true);
    expect(
      isSafePreviewImageUrl('data:image/svg+xml;utf8,<svg></svg>'),
    ).toBe(false);
    expect(
      isSafePreviewImageUrl('http://insecure.example.com/q1.png'),
    ).toBe(false);
    expect(isSafePreviewImageUrl('javascript:alert(1)')).toBe(false);
    expect(isSafePreviewImageUrl('data:text/html,<script>alert(1)</script>')).toBe(
      false,
    );
    expect(isSafePreviewImageUrl('//evil.example.com/a.png')).toBe(false);

    const html = renderToStaticMarkup(
      <QuestionPreviewImage
        image={{
          src: 'javascript:alert(1)',
          alt: 'Ảnh không hợp lệ',
        }}
      />,
    );

    expect(html).toContain('data-image-fallback="true"');
    expect(html).toContain('Đường dẫn ảnh không hợp lệ');
    expect(html).not.toContain('Thử tải lại ảnh');
    expect(html).not.toContain('javascript:');
  });
});
