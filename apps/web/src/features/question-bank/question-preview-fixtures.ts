import type {
  QuestionPreviewItem,
  TeacherSolutionData,
} from './question-preview-types';

export const sampleTeacherQuestionPreview: {
  question: QuestionPreviewItem;
  solution: TeacherSolutionData;
} = {
  question: {
    id: 'q-preview-math-01',
    order: 68,
    versionNumber: 2,
    status: 'draft',
    subjectCode: 'math',
    sectionLabel: 'Toán học',
    topicName: 'Tích phân & Ứng dụng',
    difficulty: 'medium',
    points: 10,
    estimatedMinutes: 2,
    prompt:
      'Dựa vào dữ kiện bảng số liệu và đồ thị minh họa, tính giá trị tích phân $I = \\int_0^1 (3x^2 + 2x)\\,dx$.',
    image: {
      src: '/vact-score-trend.svg',
      alt: 'Đồ thị minh họa xu hướng hàm số trên đoạn [0, 1]',
      caption: 'Hình 1: Biểu đồ minh họa công thức $f(x) = 3x^2 + 2x$.',
    },
    stimulusGroup: {
      id: 'grp-preview-01',
      title: 'Dữ kiện chung: Mô hình tăng trưởng theo thời gian',
      sectionCode: 'math',
      questionOrders: [68, 69],
      passage:
        'Xét tốc độ tích lũy $f(x) = 3x^2 + 2x$ trên khoảng $x \\in [0, 1]$ với các mốc đo đạc trong bảng dưới đây.',
      table: {
        caption: 'Bảng giá trị mẫu của $f(x)$',
        headers: ['$x$', '$0$', '$0{,}5$', '$1$'],
        rows: [['$f(x)$', '$0$', '$1{,}75$', '$5$']],
      },
    },
    options: [
      { id: 'opt-a', label: 'A', content: '$I = 1$' },
      { id: 'opt-b', label: 'B', content: '$I = 2$' },
      { id: 'opt-c', label: 'C', content: '$I = 3$' },
      { id: 'opt-d', label: 'D', content: '$I = 5$' },
    ],
    tags: ['tich-phan', 'toan-vact'],
    source: 'Ngân hàng mẫu V-ACT 2026',
  },
  solution: {
    correctOptionId: 'opt-b',
    hint: 'Tìm nguyên hàm $F(x) = x^3 + x^2$ rồi áp dụng công thức Newton-Leibniz.',
    explanation:
      'Ta có $\\int_0^1 (3x^2 + 2x)\\,dx = \\left[x^3 + x^2\\right]_0^1 = (1 + 1) - 0 = 2$. Chọn phương án B.',
  },
};
