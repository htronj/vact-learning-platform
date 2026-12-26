import { z } from 'zod';
import { questionDifficultySchema, type QuestionDifficulty } from './questions';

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

export const questionImportSubjectCodeSchema = z.enum([
  'vi',
  'en',
  'math',
  'sci',
]);
export type QuestionImportSubjectCode = z.infer<
  typeof questionImportSubjectCodeSchema
>;

export const QUESTION_IMPORT_SUBJECT_LABELS: Record<
  QuestionImportSubjectCode,
  string
> = {
  vi: 'Tiếng Việt',
  en: 'Tiếng Anh',
  math: 'Toán học',
  sci: 'Tư duy khoa học',
};

const MAX_IMPORT_CODE_LENGTH = 64;
const MAX_IMPORT_TOPIC_LENGTH = 200;
const MAX_IMPORT_CONTENT_LENGTH = 20000;
const MAX_IMPORT_OPTION_LENGTH = 4000;
const MAX_IMPORT_GROUP_LENGTH = 120;

export const questionImportDraftRowSchema = z
  .object({
    externalCode: z.string().trim().max(MAX_IMPORT_CODE_LENGTH).nullable(),
    subjectCode: questionImportSubjectCodeSchema,
    topicLabel: z.string().trim().min(1).max(MAX_IMPORT_TOPIC_LENGTH),
    difficulty: questionDifficultySchema.nullable(),
    content: z.string().trim().min(1).max(MAX_IMPORT_CONTENT_LENGTH),
    options: z
      .array(z.string().trim().min(1).max(MAX_IMPORT_OPTION_LENGTH))
      .min(2)
      .max(4),
    correctOptionIndex: z.number().int().min(1).max(4),
    explanation: z.string().trim().max(MAX_IMPORT_CONTENT_LENGTH).nullable(),
    groupCode: z.string().trim().max(MAX_IMPORT_GROUP_LENGTH).nullable(),
  })
  .strict()
  .refine((value) => value.correctOptionIndex <= value.options.length, {
    message: 'Đáp án đúng phải trỏ tới một phương án đã nhập.',
    path: ['correctOptionIndex'],
  });
export type QuestionImportDraftRow = z.infer<
  typeof questionImportDraftRowSchema
>;

export type QuestionImportRowIssue = {
  field: QuestionImportColumnKey | 'row';
  message: string;
};

export type QuestionImportParsedRow = {
  rowNumber: number;
  raw: Record<QuestionImportColumnKey, string>;
  status: 'valid' | 'invalid';
  draft: QuestionImportDraftRow | null;
  issues: QuestionImportRowIssue[];
};

const OPTION_KEYS = [
  'phuong_an_a',
  'phuong_an_b',
  'phuong_an_c',
  'phuong_an_d',
] as const;
const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;

export function normalizeImportText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const SUBJECT_ALIASES: Record<string, QuestionImportSubjectCode> = {
  vi: 'vi',
  tv: 'vi',
  'tieng viet': 'vi',
  en: 'en',
  ta: 'en',
  'tieng anh': 'en',
  english: 'en',
  math: 'math',
  toan: 'math',
  'toan hoc': 'math',
  sci: 'sci',
  science: 'sci',
  'tu duy khoa hoc': 'sci',
  'khoa hoc': 'sci',
};

const DIFFICULTY_ALIASES: Record<string, QuestionDifficulty> = {
  easy: 'easy',
  de: 'easy',
  medium: 'medium',
  'trung binh': 'medium',
  tb: 'medium',
  hard: 'hard',
  kho: 'hard',
};

const ANSWER_INDEX_BY_TOKEN: Record<string, number> = {
  a: 1,
  '1': 1,
  b: 2,
  '2': 2,
  c: 3,
  '3': 3,
  d: 4,
  '4': 4,
};

function normalizeRawCells(
  cells: Partial<Record<QuestionImportColumnKey, string>>,
): Record<QuestionImportColumnKey, string> {
  return {
    ma_cau: String(cells.ma_cau ?? '').trim(),
    phan: String(cells.phan ?? '').trim(),
    chuyen_de: String(cells.chuyen_de ?? '').trim(),
    do_kho: String(cells.do_kho ?? '').trim(),
    noi_dung: String(cells.noi_dung ?? '').trim(),
    phuong_an_a: String(cells.phuong_an_a ?? '').trim(),
    phuong_an_b: String(cells.phuong_an_b ?? '').trim(),
    phuong_an_c: String(cells.phuong_an_c ?? '').trim(),
    phuong_an_d: String(cells.phuong_an_d ?? '').trim(),
    dap_an: String(cells.dap_an ?? '').trim(),
    loi_giai: String(cells.loi_giai ?? '').trim(),
    nhom: String(cells.nhom ?? '').trim(),
  };
}

const rawRowValidationSchema = z
  .object({
    ma_cau: z.string(),
    phan: z.string(),
    chuyen_de: z.string(),
    do_kho: z.string(),
    noi_dung: z.string(),
    phuong_an_a: z.string(),
    phuong_an_b: z.string(),
    phuong_an_c: z.string(),
    phuong_an_d: z.string(),
    dap_an: z.string(),
    loi_giai: z.string(),
    nhom: z.string(),
  })
  .superRefine((raw, ctx) => {
    if (raw.ma_cau.length > MAX_IMPORT_CODE_LENGTH) {
      ctx.addIssue({
        code: 'custom',
        path: ['ma_cau'],
        message: `Mã câu tối đa ${MAX_IMPORT_CODE_LENGTH} ký tự.`,
      });
    }

    const normalizedSubject = normalizeImportText(raw.phan);
    if (!normalizedSubject) {
      ctx.addIssue({
        code: 'custom',
        path: ['phan'],
        message: 'Thiếu phần thi (vi, en, math hoặc sci).',
      });
    } else if (
      !Object.prototype.hasOwnProperty.call(SUBJECT_ALIASES, normalizedSubject)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['phan'],
        message: `Phần thi "${raw.phan}" không hợp lệ. Chỉ chấp nhận vi, en, math hoặc sci.`,
      });
    }

    if (!raw.chuyen_de) {
      ctx.addIssue({
        code: 'custom',
        path: ['chuyen_de'],
        message: 'Thiếu chuyên đề.',
      });
    } else if (raw.chuyen_de.length > MAX_IMPORT_TOPIC_LENGTH) {
      ctx.addIssue({
        code: 'custom',
        path: ['chuyen_de'],
        message: `Chuyên đề tối đa ${MAX_IMPORT_TOPIC_LENGTH} ký tự.`,
      });
    }

    if (raw.do_kho) {
      const normalizedDifficulty = normalizeImportText(raw.do_kho);
      if (
        !Object.prototype.hasOwnProperty.call(
          DIFFICULTY_ALIASES,
          normalizedDifficulty,
        )
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['do_kho'],
          message: `Độ khó "${raw.do_kho}" không hợp lệ. Dùng easy (dễ), medium (trung bình) hoặc hard (khó).`,
        });
      }
    }

    if (!raw.noi_dung) {
      ctx.addIssue({
        code: 'custom',
        path: ['noi_dung'],
        message: 'Thiếu nội dung câu hỏi.',
      });
    } else if (raw.noi_dung.length > MAX_IMPORT_CONTENT_LENGTH) {
      ctx.addIssue({
        code: 'custom',
        path: ['noi_dung'],
        message: `Nội dung câu hỏi tối đa ${MAX_IMPORT_CONTENT_LENGTH} ký tự.`,
      });
    }

    if (!raw.phuong_an_a) {
      ctx.addIssue({
        code: 'custom',
        path: ['phuong_an_a'],
        message: 'Thiếu phương án A.',
      });
    }
    if (!raw.phuong_an_b) {
      ctx.addIssue({
        code: 'custom',
        path: ['phuong_an_b'],
        message: 'Thiếu phương án B.',
      });
    }
    if (!raw.phuong_an_c && raw.phuong_an_d) {
      ctx.addIssue({
        code: 'custom',
        path: ['phuong_an_c'],
        message: 'Không được bỏ trống phương án C khi đã nhập phương án D.',
      });
    }

    OPTION_KEYS.forEach((key, idx) => {
      if (raw[key].length > MAX_IMPORT_OPTION_LENGTH) {
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: `Phương án ${OPTION_LETTERS[idx]} tối đa ${MAX_IMPORT_OPTION_LENGTH} ký tự.`,
        });
      }
    });

    const contiguousOptions: string[] = [];
    for (const key of OPTION_KEYS) {
      if (!raw[key]) break;
      contiguousOptions.push(raw[key]);
    }

    const answerToken = raw.dap_an.toLowerCase();
    if (!answerToken) {
      ctx.addIssue({
        code: 'custom',
        path: ['dap_an'],
        message: 'Thiếu đáp án đúng (A–D hoặc 1–4).',
      });
    } else if (
      !Object.prototype.hasOwnProperty.call(ANSWER_INDEX_BY_TOKEN, answerToken)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['dap_an'],
        message: `Đáp án "${raw.dap_an}" không hợp lệ. Chỉ chấp nhận A–D hoặc 1–4.`,
      });
    } else {
      const answerIndex = ANSWER_INDEX_BY_TOKEN[answerToken]!;
      if (
        contiguousOptions.length >= 2 &&
        answerIndex > contiguousOptions.length &&
        !(!raw.phuong_an_c && raw.phuong_an_d)
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['dap_an'],
          message: `Đáp án ${OPTION_LETTERS[answerIndex - 1]} không hợp lệ vì câu hỏi chỉ có ${contiguousOptions.length} phương án.`,
        });
      }
    }

    if (raw.loi_giai.length > MAX_IMPORT_CONTENT_LENGTH) {
      ctx.addIssue({
        code: 'custom',
        path: ['loi_giai'],
        message: `Lời giải tối đa ${MAX_IMPORT_CONTENT_LENGTH} ký tự.`,
      });
    }

    if (raw.nhom.length > MAX_IMPORT_GROUP_LENGTH) {
      ctx.addIssue({
        code: 'custom',
        path: ['nhom'],
        message: `Mã nhóm tối đa ${MAX_IMPORT_GROUP_LENGTH} ký tự.`,
      });
    }
  });

/**
 * Validates and normalizes one raw import row (shared by CSV, .xlsx, and .docx)
 * using Zod and returns Vietnamese field-level error details.
 */
export function validateQuestionImportRow(
  rowNumber: number,
  cells: Partial<Record<QuestionImportColumnKey, string>>,
): QuestionImportParsedRow {
  const raw = normalizeRawCells(cells);
  const checked = rawRowValidationSchema.safeParse(raw);

  if (!checked.success) {
    const issues: QuestionImportRowIssue[] = checked.error.issues.map(
      (issue) => {
        const key = issue.path[0];
        const parsedKey = questionImportColumnKeySchema.safeParse(key);
        return {
          field: parsedKey.success ? parsedKey.data : 'row',
          message: issue.message,
        };
      },
    );
    return {
      rowNumber,
      raw,
      status: 'invalid',
      draft: null,
      issues,
    };
  }

  const options = OPTION_KEYS.map((key) => raw[key]).filter(
    (value) => value.length > 0,
  );
  const subjectCode = SUBJECT_ALIASES[normalizeImportText(raw.phan)]!;
  const difficulty = raw.do_kho
    ? (DIFFICULTY_ALIASES[normalizeImportText(raw.do_kho)] ?? null)
    : null;
  const correctOptionIndex = ANSWER_INDEX_BY_TOKEN[raw.dap_an.toLowerCase()]!;

  const draftCheck = questionImportDraftRowSchema.safeParse({
    externalCode: raw.ma_cau || null,
    subjectCode,
    topicLabel: raw.chuyen_de,
    difficulty,
    content: raw.noi_dung,
    options,
    correctOptionIndex,
    explanation: raw.loi_giai || null,
    groupCode: raw.nhom || null,
  });

  if (!draftCheck.success) {
    return {
      rowNumber,
      raw,
      status: 'invalid',
      draft: null,
      issues: draftCheck.error.issues.map((issue) => ({
        field: issue.path[0] === 'correctOptionIndex' ? 'dap_an' : 'row',
        message: issue.message,
      })),
    };
  }

  return {
    rowNumber,
    raw,
    status: 'valid',
    draft: draftCheck.data,
    issues: [],
  };
}

export function validateQuestionImportRows(
  rawRows: ReadonlyArray<{
    rowNumber: number;
    cells: Partial<Record<QuestionImportColumnKey, string>>;
  }>,
): QuestionImportParsedRow[] {
  return rawRows.map(({ rowNumber, cells }) =>
    validateQuestionImportRow(rowNumber, cells),
  );
}

export const questionImportSourceFormatSchema = z.enum(['csv', 'xlsx', 'docx']);
export type QuestionImportSourceFormat = z.infer<
  typeof questionImportSourceFormatSchema
>;

export const importQuestionDraftsItemSchema =
  questionImportDraftRowSchema.extend({
    rowNumber: z.number().int().positive().max(2_147_483_647),
  });
export type ImportQuestionDraftsItem = z.infer<
  typeof importQuestionDraftsItemSchema
>;

export const importQuestionDraftsBodySchema = z
  .object({
    idempotencyKey: z.string().trim().min(1).max(128),
    fileName: z.string().trim().min(1).max(255),
    sourceFormat: questionImportSourceFormatSchema.default('csv'),
    items: z.array(importQuestionDraftsItemSchema).min(1).max(500),
  })
  .strict();
export type ImportQuestionDraftsBody = z.infer<
  typeof importQuestionDraftsBodySchema
>;

export const importQuestionDraftsResponseSchema = z.object({
  jobId: z.string().uuid(),
  replayed: z.boolean(),
  totalRows: z.number().int().nonnegative(),
  createdCount: z.number().int().nonnegative(),
  skippedCount: z.number().int().nonnegative(),
  createdQuestionIds: z.array(z.string().uuid()),
  skippedRowNumbers: z.array(z.number().int().positive()),
});
export type ImportQuestionDraftsResponse = z.infer<
  typeof importQuestionDraftsResponseSchema
>;

export type ExistingQuestionFingerprintInput = {
  questionId: string;
  subjectCode: QuestionImportSubjectCode;
  content: string;
};

export type QuestionImportDuplicateMatch = {
  rowNumber: number;
  reason: 'in_file' | 'existing';
  matchedRowNumber?: number;
  matchedQuestionId?: string;
  normalizedKey: string;
};

export type QuestionImportDuplicateReport = {
  duplicateRowNumbers: number[];
  byRowNumber: Record<number, QuestionImportDuplicateMatch>;
  count: number;
};

/**
 * Matches SQL `private.normalize_question_import_hash` normalization:
 * NFC Unicode normalization, collapsed whitespace, trimmed, and lowercased.
 */
export function normalizeQuestionContentForHash(content: string): string {
  return content.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
}

export function questionImportContentKey(
  subjectCode: QuestionImportSubjectCode,
  content: string,
): string {
  return `${subjectCode}\n${normalizeQuestionContentForHash(content)}`;
}

/**
 * Computes a SHA-256 hex digest using the same Unicode NFC, whitespace
 * collapsing, trimming, and lowercasing rules as SQL
 * `private.normalize_question_import_hash`. Uses `subjectCode` instead of the
 * database `subject_id` UUID so browser callers do not depend on UUID lookups.
 */
export async function computeQuestionImportContentHashHex(
  subjectCode: QuestionImportSubjectCode,
  content: string,
): Promise<string> {
  const input = new TextEncoder().encode(
    questionImportContentKey(subjectCode, content),
  );
  const digest = await globalThis.crypto.subtle.digest('SHA-256', input);
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
}

/**
 * Detects exact normalized duplicates (same subject + normalized content) both
 * against existing questions and within the uploaded file itself (T028.5).
 * Near-similar rows with different wording, numbers, or punctuation are NOT flagged.
 */
export function detectQuestionImportDuplicates(
  rows: readonly QuestionImportParsedRow[],
  existingQuestions: readonly ExistingQuestionFingerprintInput[] = [],
): QuestionImportDuplicateReport {
  const existingByKey = new Map<string, string>();
  for (const existing of existingQuestions) {
    const key = questionImportContentKey(
      existing.subjectCode,
      existing.content,
    );
    if (!existingByKey.has(key)) {
      existingByKey.set(key, existing.questionId);
    }
  }

  const firstRowByKey = new Map<string, number>();
  const byRowNumber: Record<number, QuestionImportDuplicateMatch> = {};
  const duplicateRowNumbers: number[] = [];

  for (const row of rows) {
    if (row.status !== 'valid' || !row.draft) continue;
    const key = questionImportContentKey(
      row.draft.subjectCode,
      row.draft.content,
    );

    const existingId = existingByKey.get(key);
    if (existingId !== undefined) {
      byRowNumber[row.rowNumber] = {
        rowNumber: row.rowNumber,
        reason: 'existing',
        matchedQuestionId: existingId,
        normalizedKey: key,
      };
      duplicateRowNumbers.push(row.rowNumber);
      continue;
    }

    const firstRowNumber = firstRowByKey.get(key);
    if (firstRowNumber !== undefined) {
      byRowNumber[row.rowNumber] = {
        rowNumber: row.rowNumber,
        reason: 'in_file',
        matchedRowNumber: firstRowNumber,
        normalizedKey: key,
      };
      duplicateRowNumbers.push(row.rowNumber);
      continue;
    }

    firstRowByKey.set(key, row.rowNumber);
  }

  return {
    duplicateRowNumbers,
    byRowNumber,
    count: duplicateRowNumbers.length,
  };
}
