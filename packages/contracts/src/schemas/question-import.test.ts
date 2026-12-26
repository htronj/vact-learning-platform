import { describe, expect, it } from 'vitest';
import {
  buildQuestionImportTemplateCsv,
  computeQuestionImportContentHashHex,
  detectQuestionImportDuplicates,
  escapeCsvCell,
  normalizeQuestionContentForHash,
  QUESTION_IMPORT_COLUMNS,
  QUESTION_IMPORT_SAMPLE_ROWS,
  QUESTION_IMPORT_TEMPLATE_FILENAME,
  questionImportColumnKeySchema,
  validateQuestionImportRow,
  validateQuestionImportRows,
} from './question-import';

function parseRfc4180(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < csv.length; i += 1) {
    const ch = csv[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (csv[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r' && csv[i + 1] === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      i += 1;
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field);
  rows.push(row);
  return rows;
}

describe('T028.1 question import CSV template', () => {
  it('defines the 12 canonical columns including required and optional fields', () => {
    expect(QUESTION_IMPORT_TEMPLATE_FILENAME).toBe('vact-mau-nhap-cau-hoi.csv');
    expect(QUESTION_IMPORT_COLUMNS.map((col) => col.key)).toEqual([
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

    for (const col of QUESTION_IMPORT_COLUMNS) {
      expect(questionImportColumnKeySchema.safeParse(col.key).success).toBe(
        true,
      );
    }

    const requiredKeys = QUESTION_IMPORT_COLUMNS.filter((c) => c.required).map(
      (c) => c.key,
    );
    expect(requiredKeys).toEqual([
      'phan',
      'chuyen_de',
      'noi_dung',
      'phuong_an_a',
      'phuong_an_b',
      'dap_an',
    ]);
  });

  it('escapes commas, quotes, newlines, and formula prefixes safely', () => {
    expect(escapeCsvCell('đơn giản')).toBe('đơn giản');
    expect(escapeCsvCell('a, b')).toBe('"a, b"');
    expect(escapeCsvCell('Câu nói "hay"')).toBe('"Câu nói ""hay"""');
    expect(escapeCsvCell('dòng 1\ndòng 2')).toBe('"dòng 1\ndòng 2"');
    expect(escapeCsvCell('=1+1')).toBe("'=1+1");
    expect(escapeCsvCell('+SUM(A1)')).toBe("'+SUM(A1)");
    expect(escapeCsvCell('-5')).toBe("'-5");
    expect(escapeCsvCell('@cmd')).toBe("'@cmd");
    expect(escapeCsvCell('\tval')).toBe("'\tval");
    expect(escapeCsvCell('  =1+1')).toBe("'  =1+1");
    expect(escapeCsvCell('\r=1+1')).toBe('"\'\r=1+1"');
    expect(escapeCsvCell('\n=1+1')).toBe('"\'\n=1+1"');
  });

  it('builds a UTF-8 BOM + CRLF CSV round-tripping all 12 columns and 4 DB subject codes', () => {
    const csvWithBom = buildQuestionImportTemplateCsv();
    expect(csvWithBom.startsWith('\uFEFF')).toBe(true);
    expect(csvWithBom).toContain('\r\n');

    const csvWithoutBom = buildQuestionImportTemplateCsv({ includeBom: false });
    expect(csvWithoutBom.startsWith('\uFEFF')).toBe(false);

    const parsed = parseRfc4180(csvWithoutBom);
    expect(parsed).toHaveLength(1 + QUESTION_IMPORT_SAMPLE_ROWS.length);
    expect(parsed[0]).toEqual(QUESTION_IMPORT_COLUMNS.map((col) => col.key));
    for (const row of parsed.slice(1)) {
      expect(row).toHaveLength(QUESTION_IMPORT_COLUMNS.length);
    }

    expect(QUESTION_IMPORT_SAMPLE_ROWS.map((row) => row.phan).sort()).toEqual([
      'en',
      'math',
      'sci',
      'vi',
    ]);

    for (const sample of QUESTION_IMPORT_SAMPLE_ROWS) {
      const optionKey =
        `phuong_an_${sample.dap_an.toLowerCase()}` as keyof typeof sample;
      expect(sample[optionKey].trim().length).toBeGreaterThan(0);
    }
  });
});

describe('T028.2 question import row Zod validation', () => {
  it('validates all sample rows and normalizes Vietnamese/English aliases', () => {
    const validatedSamples = validateQuestionImportRows(
      QUESTION_IMPORT_SAMPLE_ROWS.map((cells, idx) => ({
        rowNumber: idx + 2,
        cells,
      })),
    );
    expect(validatedSamples.every((r) => r.status === 'valid')).toBe(true);

    const aliased = validateQuestionImportRow(2, {
      phan: 'Tư duy khoa học',
      chuyen_de: 'Đọc biểu đồ',
      do_kho: 'Trung bình',
      noi_dung: 'Câu hỏi khoa học',
      phuong_an_a: 'PA 1',
      phuong_an_b: 'PA 2',
      dap_an: '2',
    });
    expect(aliased.status).toBe('valid');
    expect(aliased.draft).toEqual({
      externalCode: null,
      subjectCode: 'sci',
      topicLabel: 'Đọc biểu đồ',
      difficulty: 'medium',
      content: 'Câu hỏi khoa học',
      options: ['PA 1', 'PA 2'],
      correctOptionIndex: 2,
      explanation: null,
      groupCode: null,
    });
  });

  it('rejects prototype keys, invalid subjects/difficulties, gapped options, and out-of-range answers', () => {
    const badRow = validateQuestionImportRow(3, {
      phan: 'toString',
      chuyen_de: '   ',
      do_kho: 'constructor',
      noi_dung: '',
      phuong_an_a: 'A',
      phuong_an_b: 'B',
      phuong_an_c: '',
      phuong_an_d: 'D',
      dap_an: 'E',
    });
    expect(badRow.status).toBe('invalid');
    expect(badRow.draft).toBeNull();
    const issueFields = badRow.issues.map((i) => i.field);
    expect(issueFields).toContain('phan');
    expect(issueFields).toContain('chuyen_de');
    expect(issueFields).toContain('do_kho');
    expect(issueFields).toContain('noi_dung');
    expect(issueFields).toContain('phuong_an_c');
    expect(issueFields).toContain('dap_an');

    const outOfRange = validateQuestionImportRow(4, {
      phan: 'math',
      chuyen_de: 'Đại số',
      noi_dung: 'Tính $1 + 1$',
      phuong_an_a: '1',
      phuong_an_b: '2',
      dap_an: 'D',
    });
    expect(outOfRange.status).toBe('invalid');
    expect(outOfRange.issues).toEqual([
      {
        field: 'dap_an',
        message: 'Đáp án D không hợp lệ vì câu hỏi chỉ có 2 phương án.',
      },
    ]);

    const gappedOnly = validateQuestionImportRow(5, {
      phan: 'math',
      chuyen_de: 'Đại số',
      noi_dung: 'Câu có khoảng trống',
      phuong_an_a: '1',
      phuong_an_b: '2',
      phuong_an_c: '',
      phuong_an_d: '4',
      dap_an: 'D',
    });
    expect(gappedOnly.issues).toEqual([
      {
        field: 'phuong_an_c',
        message: 'Không được bỏ trống phương án C khi đã nhập phương án D.',
      },
    ]);

    const missingOptionB = validateQuestionImportRow(6, {
      phan: 'vi',
      chuyen_de: 'Từ vựng',
      noi_dung: 'Câu thiếu B',
      phuong_an_a: '1',
      phuong_an_b: '',
      dap_an: 'B',
    });
    expect(missingOptionB.issues).toEqual([
      { field: 'phuong_an_b', message: 'Thiếu phương án B.' },
    ]);

    const protoAnswer = validateQuestionImportRow(7, {
      phan: 'tv',
      do_kho: 'tb',
      chuyen_de: 'Ngữ pháp',
      noi_dung: 'Câu đáp án lỗi',
      phuong_an_a: '1',
      phuong_an_b: '2',
      dap_an: '__proto__',
    });
    expect(protoAnswer.issues).toEqual([
      {
        field: 'dap_an',
        message: 'Đáp án "__proto__" không hợp lệ. Chỉ chấp nhận A–D hoặc 1–4.',
      },
    ]);
  });

  it('enforces max character lengths on code, content, options, and explanation', () => {
    const tooLong = validateQuestionImportRow(5, {
      ma_cau: 'x'.repeat(65),
      phan: 'en',
      chuyen_de: 'c'.repeat(201),
      noi_dung: 'q'.repeat(20001),
      phuong_an_a: 'a'.repeat(4001),
      phuong_an_b: 'ok',
      dap_an: 'A',
      loi_giai: 'e'.repeat(20001),
      nhom: 'g'.repeat(121),
    });
    expect(tooLong.status).toBe('invalid');
    expect(tooLong.issues.map((i) => i.field).sort()).toEqual([
      'chuyen_de',
      'loi_giai',
      'ma_cau',
      'nhom',
      'noi_dung',
      'phuong_an_a',
    ]);
  });
});

describe('T028.5 normalized duplicate detection and hashing', () => {
  it('matches NFC/NFD Vietnamese text, collapsed whitespace, and case for SHA-256 hashing', async () => {
    const nfc = 'Tính   tổng  $1 + 1$  bằng mấy?';
    const nfd = 'tính tổng $1 + 1$ bằng mấy?'.normalize('NFD');
    const nearSimilar = 'Tính tổng $1 + 2$ bằng mấy?';

    expect(normalizeQuestionContentForHash(nfc)).toBe(
      normalizeQuestionContentForHash(nfd),
    );
    const hashA = await computeQuestionImportContentHashHex('math', nfc);
    const hashB = await computeQuestionImportContentHashHex('math', nfd);
    const hashNear = await computeQuestionImportContentHashHex(
      'math',
      nearSimilar,
    );
    const hashOtherSubject = await computeQuestionImportContentHashHex(
      'vi',
      nfc,
    );

    expect(hashA).toMatch(/^[0-9a-f]{64}$/);
    expect(hashA).toBe(hashB);
    expect(hashA).not.toBe(hashNear);
    expect(hashA).not.toBe(hashOtherSubject);
  });

  it('flags exact normalized duplicates (in-file and existing) while ignoring near-similar rows and other subjects', () => {
    const rows = validateQuestionImportRows([
      {
        rowNumber: 2,
        cells: {
          phan: 'math',
          chuyen_de: 'Đại số',
          noi_dung: 'Tính   $1 + 1$?',
          phuong_an_a: '1',
          phuong_an_b: '2',
          dap_an: 'B',
        },
      },
      {
        rowNumber: 3,
        cells: {
          phan: 'math',
          chuyen_de: 'Đại số',
          noi_dung: '  tính $1 + 1$? ',
          phuong_an_a: '1',
          phuong_an_b: '2',
          dap_an: 'B',
        },
      },
      {
        rowNumber: 4,
        cells: {
          phan: 'math',
          chuyen_de: 'Đại số',
          noi_dung: 'Tính $1 + 2$?',
          phuong_an_a: '2',
          phuong_an_b: '3',
          dap_an: 'B',
        },
      },
      {
        rowNumber: 5,
        cells: {
          phan: 'vi',
          chuyen_de: 'Ngữ văn',
          noi_dung: 'Tính $1 + 1$?',
          phuong_an_a: '1',
          phuong_an_b: '2',
          dap_an: 'B',
        },
      },
      {
        rowNumber: 6,
        cells: {
          phan: 'sci',
          chuyen_de: 'Vật lý',
          noi_dung: '  câu   hỏi   đã có  ',
          phuong_an_a: 'A',
          phuong_an_b: 'B',
          dap_an: 'A',
        },
      },
    ]);

    const report = detectQuestionImportDuplicates(rows, [
      {
        questionId: '00000000-0000-4000-8000-000000002850',
        subjectCode: 'sci',
        content: 'Câu hỏi đã có',
      },
    ]);

    expect(report.count).toBe(2);
    expect(report.duplicateRowNumbers).toEqual([3, 6]);
    expect(report.byRowNumber[3]).toMatchObject({
      reason: 'in_file',
      matchedRowNumber: 2,
    });
    expect(report.byRowNumber[6]).toMatchObject({
      reason: 'existing',
      matchedQuestionId: '00000000-0000-4000-8000-000000002850',
    });
    expect(report.byRowNumber[4]).toBeUndefined();
    expect(report.byRowNumber[5]).toBeUndefined();
  });
});
