import { buildQuestionImportTemplateCsv } from '@vact/contracts';
import { describe, expect, it } from 'vitest';
import {
  normalizeImportHeader,
  parseCsvRecords,
  parseQuestionImportCsv,
} from './question-import-csv';

describe('T028.2 browser CSV parser', () => {
  it('round-trips the generated template CSV with 4 valid rows and no errors', () => {
    const csv = buildQuestionImportTemplateCsv({ includeBom: true });
    const result = parseQuestionImportCsv(csv);

    expect(result.headerErrors).toEqual([]);
    expect(result.syntaxErrors).toEqual([]);
    expect(result.unknownHeaders).toEqual([]);
    expect(result.validCount).toBe(4);
    expect(result.invalidCount).toBe(0);
    expect(result.rows.map((r) => r.rowNumber)).toEqual([2, 3, 4, 5]);
    expect(result.rows.map((r) => r.draft?.subjectCode)).toEqual([
      'vi',
      'en',
      'math',
      'sci',
    ]);
  });

  it('tracks Excel line numbers accurately across multi-line quoted cells and blank lines', () => {
    const csv = [
      '\uFEFFMã câu,Phần thi,Chuyên đề,Độ khó,Nội dung,Phương án A,Phương án B,Đáp án',
      'Q1,Tiếng Việt,Đọc hiểu,Dễ,"Dòng 1\nDòng 2, có ""trích dẫn""",PA A,PA B,A',
      '',
      'Q2,math,Đại số,Khó,"Tính $2 + 2$",3,4,B',
    ].join('\r\n');

    expect(normalizeImportHeader('Mã câu')).toBe('ma_cau');
    expect(normalizeImportHeader('Phần thi')).toBe('phan');
    expect(normalizeImportHeader('Đáp án')).toBe('dap_an');
    expect(normalizeImportHeader('không tồn tại')).toBeNull();

    const result = parseQuestionImportCsv(csv);
    expect(result.headerErrors).toEqual([]);
    expect(result.syntaxErrors).toEqual([]);
    expect(result.unknownHeaders).toEqual([]);
    expect(result.validCount).toBe(2);
    expect(result.rows[0]?.rowNumber).toBe(2);
    expect(result.rows[0]?.draft?.content).toBe(
      'Dòng 1\nDòng 2, có "trích dẫn"',
    );
    // Header (1) + multi-line Q1 (2, 3) + blank line (4) -> Q2 starts on line 5.
    expect(result.rows[1]?.rowNumber).toBe(5);
    expect(result.rows[1]?.draft?.subjectCode).toBe('math');
    expect(result.rows[1]?.draft?.correctOptionIndex).toBe(2);
  });

  it('reports syntax errors and fails fast without counting partial rows', () => {
    const unclosed = parseQuestionImportCsv(
      'phan,chuyen_de,noi_dung,phuong_an_a,phuong_an_b,dap_an\nmath,Đại số,OK,1,2,A\nmath,Đại số,"chua dong ngoac,1,2,A',
    );
    expect(unclosed.syntaxErrors).toHaveLength(1);
    expect(unclosed.syntaxErrors[0]).toContain('chưa được đóng');
    expect(unclosed.rows).toEqual([]);
    expect(unclosed.validCount).toBe(0);

    const stray = parseCsvRecords('phan,noi_dung\n"math"abc,noi dung');
    expect(stray.syntaxErrors).toHaveLength(1);
    expect(stray.syntaxErrors[0]).toContain('ngoài dấu ngoặc kép');

    const unquotedQuote = parseCsvRecords('phan,noi_dung\n  "a, b",c');
    expect(unquotedQuote.syntaxErrors).toHaveLength(2);
    expect(
      unquotedQuote.syntaxErrors.every((msg) => msg.includes('không hợp lệ')),
    ).toBe(true);

    const trailingSpace = parseCsvRecords('phan,noi_dung\n"math"   ,"ok"');
    expect(trailingSpace.syntaxErrors).toEqual([]);
    expect(trailingSpace.records[1]?.fields).toEqual(['math', 'ok']);
  });

  it('reports unknown headers, reordered columns, CR endings, header-only files, and prototype header names', () => {
    expect(normalizeImportHeader('toString')).toBeNull();
    expect(normalizeImportHeader('constructor')).toBeNull();
    expect(normalizeImportHeader('__proto__')).toBeNull();

    const headerOnly = parseQuestionImportCsv(
      'phan,chuyen_de,noi_dung,phuong_an_a,phuong_an_b,dap_an',
    );
    expect(headerOnly.headerErrors[0]).toContain('chưa có dòng dữ liệu');

    const reorderedAndUnknown = parseQuestionImportCsv(
      'dap_an,loi_gai,phuong_an_b,phuong_an_a,noi_dung,chuyen_de,phan\rB,typo,2,1,"dòng 1\rdòng 2",Đại số,math,,,',
    );
    expect(reorderedAndUnknown.headerErrors).toEqual([]);
    expect(reorderedAndUnknown.syntaxErrors).toEqual([]);
    expect(reorderedAndUnknown.unknownHeaders).toEqual(['loi_gai']);
    expect(reorderedAndUnknown.validCount).toBe(1);
    expect(reorderedAndUnknown.rows[0]?.draft?.content).toBe('dòng 1\ndòng 2');
    expect(reorderedAndUnknown.rows[0]?.draft?.correctOptionIndex).toBe(2);
  });

  it('reports missing headers, duplicate headers, empty files, and exact maxRows boundary', () => {
    expect(parseQuestionImportCsv('   \n  ').headerErrors[0]).toContain(
      'trống',
    );

    const missing = parseQuestionImportCsv('ma_cau,phan\nQ1,math');
    expect(missing.headerErrors[0]).toContain('Thiếu cột bắt buộc');

    const duplicate = parseQuestionImportCsv(
      'phan,Phần thi,chuyen_de,noi_dung,phuong_an_a,phuong_an_b,dap_an\nmath,math,Đại số,Câu,1,2,A',
    );
    expect(duplicate.headerErrors[0]).toContain('trùng lặp');

    const atLimit = parseQuestionImportCsv(
      [
        'phan,chuyen_de,noi_dung,phuong_an_a,phuong_an_b,dap_an',
        'math,Đại số,Câu 1,1,2,A',
        'math,Đại số,Câu 2,1,2,B',
      ].join('\n'),
      { maxRows: 2 },
    );
    expect(atLimit.headerErrors).toEqual([]);
    expect(atLimit.validCount).toBe(2);

    const overLimit = parseQuestionImportCsv(
      [
        'phan,chuyen_de,noi_dung,phuong_an_a,phuong_an_b,dap_an',
        'math,Đại số,Câu 1,1,2,A',
        'math,Đại số,Câu 2,1,2,B',
      ].join('\n'),
      { maxRows: 1 },
    );
    expect(overLimit.headerErrors[0]).toContain('vượt quá giới hạn');
  });

  it('flags invalid rows and extra non-empty columns with row numbers and Vietnamese reasons', () => {
    const csv = [
      'phan,chuyen_de,noi_dung,phuong_an_a,phuong_an_b,dap_an',
      'math,Đại số,Câu hợp lệ,1,2,B',
      'sai_mon,Đại số,Câu lỗi,1,2,D',
      'math,Đại số,Câu thừa cột,1,2,A,dữ liệu dư',
    ].join('\n');

    const result = parseQuestionImportCsv(csv);
    expect(result.headerErrors).toEqual([]);
    expect(result.syntaxErrors).toEqual([]);
    expect(result.validCount).toBe(1);
    expect(result.invalidCount).toBe(2);

    expect(result.rows[0]?.status).toBe('valid');
    expect(result.rows[1]?.rowNumber).toBe(3);
    expect(result.rows[1]?.issues.map((i) => i.field)).toEqual([
      'phan',
      'dap_an',
    ]);
    expect(result.rows[2]?.rowNumber).toBe(4);
    expect(result.rows[2]?.issues[0]?.field).toBe('row');
    expect(result.rows[2]?.issues[0]?.message).toContain('ngoài tiêu đề cột');
  });
});
