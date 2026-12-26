import { z } from 'zod';

export const questionImportColumnKeySchema = z.enum([
  'ma_cau',
  'phan',
  'chuyen_de',
  'do_kho',
  'noi_dung',
  'phuong_an_a',
  'phuong_an_b',
  'phuong_an_c',
  'phuong_an_d',
  'dap_an',
  'loi_giai',
  'nhom',
]);
export type QuestionImportColumnKey = z.infer<
  typeof questionImportColumnKeySchema
>;

export type QuestionImportColumnSpec = {
  key: QuestionImportColumnKey;
  label: string;
  required: boolean;
  description: string;
  example: string;
};

export const QUESTION_IMPORT_TEMPLATE_FILENAME = 'vact-mau-nhap-cau-hoi.csv';

/**
 * Canonical 12-column CSV template for V-ACT bulk question import (T028.1).
 * Shared across CSV, .xlsx (T028.6), and .docx (T028.7) import flows.
 */
export const QUESTION_IMPORT_COLUMNS: readonly QuestionImportColumnSpec[] = [
  {
    key: 'ma_cau',
    label: 'Mã câu',
    required: false,
    description: 'Mã tham chiếu nội bộ của giáo viên (tối đa 64 ký tự).',
    example: 'MATH-001',
  },
  {
    key: 'phan',
    label: 'Phần thi',
    required: true,
    description:
      'Mã hoặc tên phần thi: vi (Tiếng Việt), en (Tiếng Anh), math (Toán học), sci (Tư duy khoa học).',
    example: 'math',
  },
  {
    key: 'chuyen_de',
    label: 'Chuyên đề',
    required: true,
    description: 'Tên hoặc mã chuyên đề thuộc phần thi tương ứng.',
    example: 'Hàm số và đồ thị',
  },
  {
    key: 'do_kho',
    label: 'Độ khó',
    required: false,
    description: 'easy (dễ), medium (trung bình) hoặc hard (khó).',
    example: 'medium',
  },
  {
    key: 'noi_dung',
    label: 'Nội dung',
    required: true,
    description: 'Nội dung câu hỏi, hỗ trợ công thức LaTeX trong $...$.',
    example: 'Cho hàm số $f(x) = 2x + 1$. Tính $f(3)$.',
  },
  {
    key: 'phuong_an_a',
    label: 'Phương án A',
    required: true,
    description: 'Nội dung lựa chọn A (bắt buộc).',
    example: '5',
  },
  {
    key: 'phuong_an_b',
    label: 'Phương án B',
    required: true,
    description: 'Nội dung lựa chọn B (bắt buộc).',
    example: '6',
  },
  {
    key: 'phuong_an_c',
    label: 'Phương án C',
    required: false,
    description: 'Nội dung lựa chọn C (bắt buộc nếu có phương án D).',
    example: '7',
  },
  {
    key: 'phuong_an_d',
    label: 'Phương án D',
    required: false,
    description: 'Nội dung lựa chọn D (tùy chọn).',
    example: '8',
  },
  {
    key: 'dap_an',
    label: 'Đáp án',
    required: true,
    description: 'Chữ cái A–D (hoặc số 1–4) khớp một phương án đã nhập.',
    example: 'C',
  },
  {
    key: 'loi_giai',
    label: 'Lời giải',
    required: false,
    description: 'Lời giải chi tiết cho giáo viên và sau thời điểm công bố.',
    example: 'Thay $x = 3$ vào hàm số ta được $f(3) = 2 \\cdot 3 + 1 = 7$.',
  },
  {
    key: 'nhom',
    label: 'Nhóm',
    required: false,
    description:
      'Mã nhóm dữ kiện chung nếu câu hỏi thuộc một đoạn văn/biểu đồ.',
    example: 'NHOM-TV-01',
  },
];

export const QUESTION_IMPORT_SAMPLE_ROWS: readonly Record<
  QuestionImportColumnKey,
  string
>[] = [
  {
    ma_cau: 'VI-001',
    phan: 'vi',
    chuyen_de: 'Đọc hiểu văn bản',
    do_kho: 'easy',
    noi_dung:
      'Trong câu "Học tập là hành trình bền bỉ, không phải cuộc đua ngắn.", tác giả nhấn mạnh điều gì?',
    phuong_an_a: 'Tốc độ học tập quan trọng nhất',
    phuong_an_b: 'Sự kiên trì lâu dài trong học tập',
    phuong_an_c: 'Chỉ cần ôn tập trước kỳ thi',
    phuong_an_d: 'Không cần lập kế hoạch học',
    dap_an: 'B',
    loi_giai: 'Cụm từ "hành trình bền bỉ" trực tiếp nhấn mạnh yếu tố kiên trì.',
    nhom: 'NHOM-TV-01',
  },
  {
    ma_cau: 'EN-001',
    phan: 'en',
    chuyen_de: 'Ngữ pháp & Cấu trúc',
    do_kho: 'medium',
    noi_dung: 'Choose the best option: She ___ to Da Nang twice this year.',
    phuong_an_a: 'go',
    phuong_an_b: 'went',
    phuong_an_c: 'has been',
    phuong_an_d: 'is going',
    dap_an: 'C',
    loi_giai:
      'Cụm "twice this year" chỉ trải nghiệm tính đến hiện tại nên dùng hiện tại hoàn thành.',
    nhom: '',
  },
  {
    ma_cau: 'MATH-001',
    phan: 'math',
    chuyen_de: 'Hàm số và đồ thị',
    do_kho: 'medium',
    noi_dung: 'Cho hàm số $f(x) = 2x + 1$. Tính giá trị của $f(3)$.',
    phuong_an_a: '$5$',
    phuong_an_b: '$6$',
    phuong_an_c: '$7$',
    phuong_an_d: '$8$',
    dap_an: 'C',
    loi_giai: 'Thay $x = 3$: $f(3) = 2 \\cdot 3 + 1 = 7$.',
    nhom: '',
  },
  {
    ma_cau: 'SCI-001',
    phan: 'sci',
    chuyen_de: 'Phân tích số liệu',
    do_kho: 'hard',
    noi_dung:
      'Nếu quãng đường không đổi, khi vận tốc tăng gấp đôi thì thời gian di chuyển thay đổi thế nào?',
    phuong_an_a: 'Giảm một nửa',
    phuong_an_b: 'Tăng gấp đôi',
    phuong_an_c: 'Không đổi',
    phuong_an_d: 'Giảm bốn lần',
    dap_an: 'A',
    loi_giai: 'Vì $t = s / v$, khi $v$ tăng 2 lần thì $t$ giảm 2 lần.',
    nhom: '',
  },
];

const FORMULA_INJECTION_PREFIX = /^[\s\r\n]*[=+\-@]|^[\t\r\n]/;

/**
 * Escapes a single CSV cell per RFC 4180 and neutralizes spreadsheet formula
 * prefixes (=, +, -, @, leading whitespace/newline) so exported files open safely in Excel.
 */
export function escapeCsvCell(value: string): string {
  const safe = FORMULA_INJECTION_PREFIX.test(value) ? `'${value}` : value;
  if (
    safe.includes(',') ||
    safe.includes('"') ||
    safe.includes('\r') ||
    safe.includes('\n')
  ) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Builds the UTF-8 BOM + CRLF template CSV so Excel on Windows displays
 * Vietnamese characters accurately without manual import steps.
 */
export function buildQuestionImportTemplateCsv(options?: {
  includeBom?: boolean;
}): string {
  const includeBom = options?.includeBom ?? true;
  const header = QUESTION_IMPORT_COLUMNS.map((col) =>
    escapeCsvCell(col.key),
  ).join(',');
  const bodyRows = QUESTION_IMPORT_SAMPLE_ROWS.map((row) =>
    QUESTION_IMPORT_COLUMNS.map((col) =>
      escapeCsvCell(row[col.key] ?? ''),
    ).join(','),
  );
  const csv = [header, ...bodyRows].join('\r\n');
  return includeBom ? `\uFEFF${csv}` : csv;
}
