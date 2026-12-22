import type { ExamAttemptSnapshot } from './exam-types';

const oxyDiagramSvg = `data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180" role="img">' +
    '<rect width="320" height="180" fill="#f8fafc"/>' +
    '<line x1="30" y1="145" x2="295" y2="145" stroke="#334155" stroke-width="2"/>' +
    '<line x1="60" y1="165" x2="60" y2="20" stroke="#334155" stroke-width="2"/>' +
    '<line x1="40" y1="125" x2="275" y2="45" stroke="#1d4ed8" stroke-width="2.5"/>' +
    '<circle cx="155" cy="86" r="5" fill="#c2410c"/>' +
    '<text x="166" y="82" font-family="sans-serif" font-size="13" fill="#0f172a">A(1; 2)</text>' +
    '<text x="278" y="160" font-family="sans-serif" font-size="12" fill="#334155">x</text>' +
    '<text x="45" y="28" font-family="sans-serif" font-size="12" fill="#334155">y</text>' +
    '<text x="200" y="54" font-family="sans-serif" font-size="12" fill="#1d4ed8">d: 2x - 3y + 4 = 0</text>' +
    '</svg>',
)}`;

/**
 * Sample V-ACT exam fixture across all four sections (Tiếng Việt, Tiếng Anh,
 * Toán học, Tư duy khoa học), covering standalone questions, shared reading
 * passages, data tables, figures, and LaTeX formulas. Contains no answer keys.
 */
export const sampleExamAttempt: ExamAttemptSnapshot = {
  attemptId: 'sample',
  title: 'Đề thi thử V-ACT mẫu 01',
  mode: 'exam',
  durationMinutes: 150,
  maxScore: 120,
  isSample: true,
  sections: [
    { code: 'vi', name: 'Tiếng Việt', startOrder: 1, endOrder: 3 },
    { code: 'en', name: 'Tiếng Anh', startOrder: 4, endOrder: 6 },
    { code: 'math', name: 'Toán học', startOrder: 7, endOrder: 9 },
    { code: 'sci', name: 'Tư duy khoa học', startOrder: 10, endOrder: 12 },
  ],
  groups: [
    {
      id: 'grp-vi-01',
      title: 'Dữ kiện đọc hiểu · Câu 1–2',
      sectionCode: 'vi',
      questionOrders: [1, 2],
      passage:
        'Trong giáo dục hiện đại, khả năng tự học không chỉ dừng ở việc ghi nhớ kiến thức có sẵn mà còn là năng lực đặt câu hỏi, đối chiếu nguồn tin và liên kết các khái niệm giữa nhiều lĩnh vực. Khi người học chủ động hệ thống hóa kiến thức nền trước khi giải quyết bài toán phức hợp, tốc độ tiếp thu và độ bền trí nhớ đều tăng rõ rệt.',
    },
    {
      id: 'grp-en-01',
      title: 'Reading Passage · Questions 4–5',
      sectionCode: 'en',
      questionOrders: [4, 5],
      passage:
        'Urban green corridors connect isolated city parks with shaded walkways and native trees. Beyond lowering street-level temperatures during heatwaves, these corridors help residents choose walking or cycling for short trips and provide safe migration paths for urban birds.',
    },
    {
      id: 'grp-math-01',
      title: 'Dữ kiện hình học tọa độ Oxy · Câu 7–8',
      sectionCode: 'math',
      questionOrders: [7, 8],
      passage:
        'Trong mặt phẳng tọa độ $Oxy$, xét điểm $A(1; 2)$ và đường thẳng $d$ đi qua $A$ có vectơ pháp tuyến $\\vec{n} = (2; -3)$. Khoảng cách từ điểm $M(x_0; y_0)$ đến đường thẳng $ax + by + c = 0$ được tính bởi $$d(M, \\Delta) = \\frac{|ax_0 + by_0 + c|}{\\sqrt{a^2 + b^2}}.$$',
      figure: {
        src: oxyDiagramSvg,
        alt: 'Minh họa đường thẳng d đi qua điểm A(1; 2) trên hệ trục tọa độ Oxy',
        caption: 'Hình 1: Minh họa vị trí điểm A(1; 2) và đường thẳng d trên Oxy.',
      },
    },
    {
      id: 'grp-sci-01',
      title: 'Bảng số liệu thí nghiệm · Câu 10–12',
      sectionCode: 'sci',
      questionOrders: [10, 11, 12],
      passage:
        'Một nhóm học sinh theo dõi số bài đọc hoàn thành và độ chính xác trung bình trong ba tuần ôn luyện theo phương pháp chia nhỏ chuyên đề.',
      table: {
        caption: 'Bảng 1: Kết quả luyện tập của nhóm trong 3 tuần',
        headers: ['Thời gian', 'Số bài đọc', 'Độ chính xác (%)'],
        rows: [
          ['Tuần 1', '12 bài', '68%'],
          ['Tuần 2', '18 bài', '74%'],
          ['Tuần 3', '21 bài', '81%'],
        ],
      },
    },
  ],
  questions: [
    {
      id: 'q-01',
      order: 1,
      sectionCode: 'vi',
      groupId: 'grp-vi-01',
      prompt: 'Theo đoạn văn, yếu tố nào thể hiện cốt lõi của khả năng tự học?',
      options: [
        { id: 'q-01-a', label: 'A', content: 'Ghi nhớ nhanh mọi định nghĩa có sẵn.' },
        {
          id: 'q-01-b',
          label: 'B',
          content: 'Đặt câu hỏi, đối chiếu nguồn tin và liên kết khái niệm liên lĩnh vực.',
        },
        { id: 'q-01-c', label: 'C', content: 'Chỉ tập trung luyện một dạng bài quen thuộc.' },
        { id: 'q-01-d', label: 'D', content: 'Học thuộc lòng trước khi hiểu bản chất.' },
      ],
    },
    {
      id: 'q-02',
      order: 2,
      sectionCode: 'vi',
      groupId: 'grp-vi-01',
      prompt: 'Lợi ích trực tiếp của việc hệ thống hóa kiến thức nền trước khi làm bài phức hợp là gì?',
      options: [
        { id: 'q-02-a', label: 'A', content: 'Giảm số môn cần thi trong kỳ đánh giá.' },
        { id: 'q-02-b', label: 'B', content: 'Tăng tốc độ tiếp thu và độ bền trí nhớ.' },
        { id: 'q-02-c', label: 'C', content: 'Không cần đối chiếu lại nguồn thông tin.' },
        { id: 'q-02-d', label: 'D', content: 'Rút ngắn thời gian thi chính thức.' },
      ],
    },
    {
      id: 'q-03',
      order: 3,
      sectionCode: 'vi',
      groupId: null,
      prompt: 'Câu nào dưới đây sử dụng đúng biện pháp tu từ ẩn dụ?',
      options: [
        { id: 'q-03-a', label: 'A', content: 'Mặt trời của bắp thì nằm trên đồi, mặt trời của mẹ em nằm trên lưng.' },
        { id: 'q-03-b', label: 'B', content: 'Tiếng suối trong như tiếng hát xa.' },
        { id: 'q-03-c', label: 'C', content: 'Anh đi bộ từ nhà đến trường mỗi sáng.' },
        { id: 'q-03-d', label: 'D', content: 'Hôm nay trời nhiều mây và mát mẻ.' },
      ],
    },
    {
      id: 'q-04',
      order: 4,
      sectionCode: 'en',
      groupId: 'grp-en-01',
      prompt: 'What is the main purpose of urban green corridors mentioned in the passage?',
      options: [
        { id: 'q-04-a', label: 'A', content: 'To replace all public transit routes in a city.' },
        { id: 'q-04-b', label: 'B', content: 'To link parks, cool streets, encourage active travel, and support urban wildlife.' },
        { id: 'q-04-c', label: 'C', content: 'To expand commercial parking areas near parks.' },
        { id: 'q-04-d', label: 'D', content: 'To restrict cycling to weekend mornings.' },
      ],
    },
    {
      id: 'q-05',
      order: 5,
      sectionCode: 'en',
      groupId: 'grp-en-01',
      prompt: 'The word "isolated" in the first sentence is closest in meaning to:',
      options: [
        { id: 'q-05-a', label: 'A', content: 'Separated' },
        { id: 'q-05-b', label: 'B', content: 'Crowded' },
        { id: 'q-05-c', label: 'C', content: 'Noisy' },
        { id: 'q-05-d', label: 'D', content: 'Temporary' },
      ],
    },
    {
      id: 'q-06',
      order: 6,
      sectionCode: 'en',
      groupId: null,
      prompt: 'Choose the sentence that is grammatically correct.',
      options: [
        { id: 'q-06-a', label: 'A', content: 'Neither the teacher nor the students was late for the review.' },
        { id: 'q-06-b', label: 'B', content: 'Neither the teacher nor the students were late for the review.' },
        { id: 'q-06-c', label: 'C', content: 'Neither the teacher or the students were late for the review.' },
        { id: 'q-06-d', label: 'D', content: 'Neither the teacher nor the students is late for the review.' },
      ],
    },
    {
      id: 'q-07',
      order: 7,
      sectionCode: 'math',
      groupId: 'grp-math-01',
      prompt: 'Phương trình tổng quát của đường thẳng $d$ đi qua $A(1; 2)$ với vectơ pháp tuyến $\\vec{n} = (2; -3)$ là:',
      options: [
        { id: 'q-07-a', label: 'A', content: '$2x - 3y + 4 = 0$' },
        { id: 'q-07-b', label: 'B', content: '$2x - 3y - 4 = 0$' },
        { id: 'q-07-c', label: 'C', content: '$3x + 2y - 7 = 0$' },
        { id: 'q-07-d', label: 'D', content: '$2x + 3y - 8 = 0$' },
      ],
    },
    {
      id: 'q-08',
      order: 8,
      sectionCode: 'math',
      groupId: 'grp-math-01',
      prompt: 'Khoảng cách từ gốc tọa độ $O(0; 0)$ đến đường thẳng $d: 2x - 3y + 4 = 0$ bằng:',
      options: [
        { id: 'q-08-a', label: 'A', content: '$\\frac{4}{\\sqrt{13}}$' },
        { id: 'q-08-b', label: 'B', content: '$\\frac{2}{\\sqrt{13}}$' },
        { id: 'q-08-c', label: 'C', content: '$\\frac{4}{5}$' },
        { id: 'q-08-d', label: 'D', content: '$\\sqrt{13}$' },
      ],
    },
    {
      id: 'q-09',
      order: 9,
      sectionCode: 'math',
      groupId: null,
      prompt: 'Tọa độ đỉnh của parabol $f(x) = x^2 - 4x + 3$ là:',
      options: [
        { id: 'q-09-a', label: 'A', content: '$(2; -1)$' },
        { id: 'q-09-b', label: 'B', content: '$(-2; -1)$' },
        { id: 'q-09-c', label: 'C', content: '$(2; 1)$' },
        { id: 'q-09-d', label: 'D', content: '$(4; 3)$' },
      ],
    },
    {
      id: 'q-10',
      order: 10,
      sectionCode: 'sci',
      groupId: 'grp-sci-01',
      prompt: 'Trung bình mỗi tuần nhóm hoàn thành bao nhiêu bài đọc?',
      options: [
        { id: 'q-10-a', label: 'A', content: '15 bài' },
        { id: 'q-10-b', label: 'B', content: '16 bài' },
        { id: 'q-10-c', label: 'C', content: '17 bài' },
        { id: 'q-10-d', label: 'D', content: '18 bài' },
      ],
    },
    {
      id: 'q-11',
      order: 11,
      sectionCode: 'sci',
      groupId: 'grp-sci-01',
      prompt: 'Số bài đọc ở Tuần 2 tăng bao nhiêu phần trăm so với Tuần 1?',
      options: [
        { id: 'q-11-a', label: 'A', content: '25%' },
        { id: 'q-11-b', label: 'B', content: '30%' },
        { id: 'q-11-c', label: 'C', content: '40%' },
        { id: 'q-11-d', label: 'D', content: '50%' },
      ],
    },
    {
      id: 'q-12',
      order: 12,
      sectionCode: 'sci',
      groupId: 'grp-sci-01',
      prompt: 'Độ chính xác trung bình ở Tuần 3 tăng thêm bao nhiêu điểm phần trăm so với Tuần 1?',
      options: [
        { id: 'q-12-a', label: 'A', content: '6 điểm phần trăm' },
        { id: 'q-12-b', label: 'B', content: '7 điểm phần trăm' },
        { id: 'q-12-c', label: 'C', content: '13 điểm phần trăm' },
        { id: 'q-12-d', label: 'D', content: '19 điểm phần trăm' },
      ],
    },
  ],
};
