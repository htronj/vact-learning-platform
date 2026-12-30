import {
  buildQuestionImportTemplateCsv,
  detectQuestionImportDuplicates,
  QUESTION_IMPORT_TEMPLATE_FILENAME,
  type ExistingQuestionFingerprintInput,
} from '@vact/contracts';
import {
  DUPLICATE_QUESTION_IMPORT_CSV,
  INVALID_QUESTION_IMPORT_CSV,
  VALID_QUESTION_IMPORT_CSV,
} from '@vact/shared/fixtures/question-import';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { parseQuestionImportCsv } from './question-import-csv';
import {
  buildQuestionImportTemplateDocx,
  parseQuestionImportDocx,
  QUESTION_IMPORT_DOCX_TEMPLATE_FILENAME,
} from './question-import-docx';
import { QuestionImportPanel } from './question-import-panel';
import {
  buildQuestionImportTemplateXlsx,
  parseQuestionImportXlsx,
  QUESTION_IMPORT_XLSX_TEMPLATE_FILENAME,
} from './question-import-xlsx';

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

describe('T028.8 bulk question import matrix (CSV, XLSX, DOCX + UI)', () => {
  it('Case 1 (valid file): accepts CSV (4 rows), XLSX (4 rows matching CSV), and DOCX (5 rows) with 0 errors and ready-to-import status', async () => {
    const csvResult = parseQuestionImportCsv(
      buildQuestionImportTemplateCsv({ includeBom: true }),
    );
    expect(csvResult.headerErrors).toEqual([]);
    expect(csvResult.syntaxErrors).toEqual([]);
    expect(csvResult.validCount).toBe(4);
    expect(csvResult.invalidCount).toBe(0);

    const csvHtml = renderToStaticMarkup(
      <QuestionImportPanel
        initialPreview={{
          fileName: QUESTION_IMPORT_TEMPLATE_FILENAME,
          sourceFormat: 'csv',
          result: csvResult,
        }}
      />,
    );
    expect(csvHtml).not.toContain('role="alert"');
    expect(csvHtml).toContain('role="status"');
    expect(csvHtml).toContain('hợp lệ hoàn toàn');
    expect(csvHtml).toContain('Nhập bản nháp (4 câu)');

    const xlsxResult = await parseQuestionImportXlsx(
      toArrayBuffer(buildQuestionImportTemplateXlsx()),
    );
    expect(xlsxResult.headerErrors).toEqual([]);
    expect(xlsxResult.syntaxErrors).toEqual([]);
    expect(xlsxResult.validCount).toBe(4);
    expect(xlsxResult.invalidCount).toBe(0);
    expect(xlsxResult.rows).toEqual(csvResult.rows);

    const xlsxHtml = renderToStaticMarkup(
      <QuestionImportPanel
        initialPreview={{
          fileName: QUESTION_IMPORT_XLSX_TEMPLATE_FILENAME,
          sourceFormat: 'xlsx',
          result: xlsxResult,
        }}
      />,
    );
    expect(xlsxHtml).not.toContain('role="alert"');
    expect(xlsxHtml).toContain('role="status"');
    expect(xlsxHtml).toContain('hợp lệ hoàn toàn');
    expect(xlsxHtml).toContain('Nhập bản nháp (4 câu)');

    const docxResult = await parseQuestionImportDocx(
      toArrayBuffer(buildQuestionImportTemplateDocx()),
    );
    expect(docxResult.headerErrors).toEqual([]);
    expect(docxResult.syntaxErrors).toEqual([]);
    expect(docxResult.validCount).toBe(5);
    expect(docxResult.invalidCount).toBe(0);

    const docxHtml = renderToStaticMarkup(
      <QuestionImportPanel
        initialPreview={{
          fileName: QUESTION_IMPORT_DOCX_TEMPLATE_FILENAME,
          sourceFormat: 'docx',
          result: docxResult,
        }}
      />,
    );
    expect(docxHtml).not.toContain('role="alert"');
    expect(docxHtml).toContain('role="status"');
    expect(docxHtml).toContain('hợp lệ hoàn toàn');
    expect(docxHtml).toContain('Nhập bản nháp (5 câu)');
  });

  it('Case 2 (file with errors on exactly 2 rows): flags exact rowNumbers and Vietnamese issues, then clears after fixing and re-uploading', () => {
    const brokenResult = parseQuestionImportCsv(INVALID_QUESTION_IMPORT_CSV);
    expect(brokenResult.headerErrors).toEqual([]);
    expect(brokenResult.syntaxErrors).toEqual([]);
    expect(brokenResult.rows).toHaveLength(4);
    expect(brokenResult.validCount).toBe(2);
    expect(brokenResult.invalidCount).toBe(2);

    const invalidRows = brokenResult.rows.filter(
      (row) => row.status === 'invalid',
    );
    expect(invalidRows.map((row) => row.rowNumber)).toEqual([3, 5]);
    expect(invalidRows[0]?.issues).toHaveLength(1);
    expect(invalidRows[0]?.issues[0]?.field).toBe('phan');
    expect(invalidRows[0]?.issues[0]?.message).toContain('không hợp lệ');
    expect(invalidRows[1]?.issues).toHaveLength(1);
    expect(invalidRows[1]?.issues[0]?.field).toBe('dap_an');
    expect(invalidRows[1]?.issues[0]?.message).toContain('chỉ có 2 phương án');

    const brokenHtml = renderToStaticMarkup(
      <QuestionImportPanel
        initialPreview={{
          fileName: 'loi-2-dong.csv',
          sourceFormat: 'csv',
          result: brokenResult,
        }}
      />,
    );
    expect(brokenHtml).toContain('role="alert"');
    expect(brokenHtml).toContain('Hợp lệ (2)');
    expect(brokenHtml).toContain('Có lỗi (2)');
    expect(brokenHtml).toContain('Dòng 3');
    expect(brokenHtml).toContain('Dòng 5');
    expect(brokenHtml).toContain('không hợp lệ');
    expect(brokenHtml).toContain('chỉ có 2 phương án');

    const fixedResult = parseQuestionImportCsv(VALID_QUESTION_IMPORT_CSV);
    expect(fixedResult.headerErrors).toEqual([]);
    expect(fixedResult.syntaxErrors).toEqual([]);
    expect(fixedResult.validCount).toBe(4);
    expect(fixedResult.invalidCount).toBe(0);

    const fixedHtml = renderToStaticMarkup(
      <QuestionImportPanel
        initialPreview={{
          fileName: 'loi-2-dong.csv',
          sourceFormat: 'csv',
          result: fixedResult,
        }}
      />,
    );
    expect(fixedHtml).not.toContain('role="alert"');
    expect(fixedHtml).toContain('role="status"');
    expect(fixedHtml).toContain('hợp lệ hoàn toàn');
    expect(fixedHtml).toContain('Hợp lệ (4)');
    expect(fixedHtml).toContain('Có lỗi (0)');
  });

  it('Case 3 (repeat import twice): detects all repeated rows against existing bank and pre-checks skip checkboxes', () => {
    const csv = buildQuestionImportTemplateCsv({ includeBom: true });
    const result = parseQuestionImportCsv(csv);
    expect(result.validCount).toBe(4);

    // Simulate the 4 rows already created during the first import run (with
    // whitespace/case/NFD Unicode variation to verify normalized matching).
    const existingAfterFirstRun: ExistingQuestionFingerprintInput[] =
      result.rows.map((row, idx) => ({
        questionId: `00000000-0000-4000-8000-00000000288${idx}`,
        subjectCode: row.draft!.subjectCode,
        content: `  ${row.draft!.content.normalize('NFD').replace(/\s+/g, '   ').toUpperCase()}  `,
      }));

    const dupReport = detectQuestionImportDuplicates(
      result.rows,
      existingAfterFirstRun,
    );
    expect(dupReport.count).toBe(4);
    expect(dupReport.duplicateRowNumbers).toEqual([2, 3, 4, 5]);
    [2, 3, 4, 5].forEach((rowNumber, idx) => {
      expect(dupReport.byRowNumber[rowNumber]?.reason).toBe('existing');
      expect(dupReport.byRowNumber[rowNumber]?.matchedQuestionId).toBe(
        existingAfterFirstRun[idx]?.questionId,
      );
    });

    const repeatHtml = renderToStaticMarkup(
      <QuestionImportPanel
        initialPreview={{
          fileName: QUESTION_IMPORT_TEMPLATE_FILENAME,
          sourceFormat: 'csv',
          result,
        }}
        existingQuestions={existingAfterFirstRun}
      />,
    );
    expect(repeatHtml).toContain('Phát hiện 4 câu có nội dung trùng lặp');
    expect(repeatHtml).toContain('trùng với câu hỏi đã có trong ngân hàng');
    expect(repeatHtml).toContain('mọi câu đều đang được chọn bỏ qua');
    expect(repeatHtml).toMatch(
      /disabled=""[^>]*>[\s\S]*?Nhập bản nháp \(0 câu\)/,
    );
    expect(repeatHtml.match(/checked=""/g)).toHaveLength(4);
  });

  it('preselects skipping only the normalized duplicate in an uploaded CSV', () => {
    const result = parseQuestionImportCsv(DUPLICATE_QUESTION_IMPORT_CSV);
    expect(result.validCount).toBe(3);
    expect(result.invalidCount).toBe(0);

    const report = detectQuestionImportDuplicates(result.rows);
    expect(report.duplicateRowNumbers).toEqual([3]);
    expect(report.byRowNumber[3]).toMatchObject({
      reason: 'in_file',
      matchedRowNumber: 2,
    });

    const html = renderToStaticMarkup(
      <QuestionImportPanel
        initialPreview={{ fileName: 'trung.csv', sourceFormat: 'csv', result }}
      />,
    );
    expect(html).toContain('Nhập bản nháp (2 câu)');
    expect(html.match(/checked=""/g)).toHaveLength(1);
  });
});
