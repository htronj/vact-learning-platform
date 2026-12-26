import { describe, expect, it } from 'vitest';
import {
  buildQuestionImportTemplateCsv,
  escapeCsvCell,
  QUESTION_IMPORT_COLUMNS,
  QUESTION_IMPORT_SAMPLE_ROWS,
  QUESTION_IMPORT_TEMPLATE_FILENAME,
  questionImportColumnKeySchema,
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
