// Synthetic examples from the V-ACT prototype.

export const libraryDocuments = [
  {
    id: 'doc-ptdt',
    title: 'Phương trình đường thẳng',
    subject: 'Toán học',
    topic: 'Hình học Oxy',
    type: 'PDF',
    pages: 8,
    size: '1.2 MB',
    bookmarked: true,
    previewPages: [
      {
        heading: '1. Dạng tổng quát & tham số',
        body: 'Phương trình tổng quát: ax + by + c = 0 với vectơ pháp tuyến n = (a; b). Đường thẳng đi qua M₀(x₀; y₀) có vectơ chỉ phương u = (u₁; u₂) viết dưới dạng tham số.',
      },
      {
        heading: '2. Khoảng cách từ điểm đến đường thẳng',
        body: 'd(M, Δ) = |ax₀ + by₀ + c| / √(a² + b²). Ứng dụng nhanh cho câu hỏi trắc nghiệm V-ACT mức vận dụng.',
      },
      {
        heading: '3. Góc giữa hai đường thẳng',
        body: 'cos(Δ₁, Δ₂) = |a₁a₂ + b₁b₂| / (√(a₁² + b₁²) · √(a₂² + b₂²)). Lưu ý luôn lấy trị tuyệt đối để góc nằm trong [0°; 90°].',
      },
    ],
  },
  {
    id: 'doc-duong-tron',
    title: 'Ôn tập đường tròn Oxy',
    subject: 'Toán học',
    topic: 'Hình học Oxy',
    type: 'PDF',
    pages: 6,
    size: '940 KB',
    bookmarked: false,
    previewPages: [
      {
        heading: 'Phương trình đường tròn chuẩn',
        body: '(x − a)² + (y − b)² = R² với tâm I(a; b) và bán kính R > 0. Dạng khai triển: x² + y² − 2ax − 2by + c = 0 khi a² + b² − c > 0.',
      },
    ],
  },
  {
    id: 'doc-vecto',
    title: 'Vectơ chỉ phương và pháp tuyến',
    subject: 'Toán học',
    topic: 'Hình học Oxy',
    type: 'Tóm tắt',
    pages: 4,
    size: '620 KB',
    bookmarked: false,
    previewPages: [
      {
        heading: 'Chuyển đổi nhanh giữa u và n',
        body: 'Nếu đường thẳng có vectơ chỉ phương u = (a; b) thì một vectơ pháp tuyến là n = (−b; a) hoặc (b; −a). Tích vô hướng u · n = 0.',
      },
    ],
  },
  {
    id: 'doc-tdkh',
    title: 'Chiến thuật đọc bảng số liệu nhanh',
    subject: 'Tư duy khoa học',
    topic: 'Phân tích số liệu',
    type: 'PDF',
    pages: 10,
    size: '1.8 MB',
    bookmarked: false,
    previewPages: [
      {
        heading: '3 bước đọc biểu đồ trong 45 giây',
        body: 'Bước 1: Đọc đơn vị trục và chú giải. Bước 2: Đọc câu hỏi trước để khoanh vùng cột cần tính. Bước 3: Ước lượng tỷ lệ phần trăm thay vì chia chính xác tới chữ số thập phân thứ 3.',
      },
    ],
  },
];

export const mistakes = [
  {
    id: 'm1',
    topic: 'Phương trình đường thẳng',
    subject: 'Toán học',
    source: 'Đề thi thử V-ACT 02 · Câu 48',
    excerpt:
      'Cho đường thẳng Δ: 3x − 4y + 5 = 0. Tính khoảng cách từ M(1; −2) đến Δ.',
    timesWrong: 2,
    options: ['A. 12/5', 'B. 16/5', 'C. 14/5', 'D. 3'],
    correct: 1,
    explanation:
      'd(M, Δ) = |3(1) − 4(−2) + 5| / √(3² + (−4)²) = |3 + 8 + 5| / 5 = 16/5.',
  },
  {
    id: 'm2',
    topic: 'Phân tích số liệu',
    subject: 'Tư duy khoa học',
    source: 'Đề thi thử V-ACT 02 · Câu 97',
    excerpt:
      'So với quý I, sản lượng điện mặt trời quý III tăng xấp xỉ bao nhiêu phần trăm?',
    timesWrong: 3,
    options: ['A. 22,5%', 'B. 28,0%', 'C. 35,4%', 'D. 41,2%'],
    correct: 2,
    explanation:
      'Mức tăng tương đối = (Quý III − Quý I) / Quý I = (182 − 134,4) / 134,4 ≈ 35,4%.',
  },
  {
    id: 'm3',
    topic: 'Đọc hiểu tiếng Anh',
    subject: 'Tiếng Anh',
    source: 'Đề thi thử V-ACT 02 · Câu 52',
    excerpt: 'The word "mitigate" in paragraph 2 is closest in meaning to...',
    timesWrong: 1,
    options: ['A. worsen', 'B. alleviate', 'C. postpone', 'D. replicate'],
    correct: 1,
    explanation:
      '"mitigate" (làm dịu, giảm nhẹ) đồng nghĩa gần nhất với "alleviate".',
  },
  {
    id: 'm4',
    topic: 'Mũ và logarit',
    subject: 'Toán học',
    source: 'Đề thi thử V-ACT 01 · Câu 66',
    excerpt: 'Tập nghiệm của bất phương trình log₂(x − 1) < 3 là:',
    timesWrong: 2,
    options: ['A. (−∞; 9)', 'B. (1; 9)', 'C. (1; 8)', 'D. (0; 9)'],
    correct: 1,
    explanation:
      'Điều kiện x > 1 và x − 1 < 2³ = 8 ⇒ 1 < x < 9. Nhiều bạn quên điều kiện xác định x > 1!',
  },
];
