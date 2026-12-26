import {
  buildQuestionImportTemplateCsv,
  QUESTION_IMPORT_COLUMNS,
  QUESTION_IMPORT_SAMPLE_ROWS,
  QUESTION_IMPORT_TEMPLATE_FILENAME,
} from '@vact/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { parseQuestionImportCsv } from './question-import-csv';
import { QuestionImportPanel } from './question-import-panel';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

describe('T028.1 & T028.3 QuestionImportPanel', () => {
  it('renders template download action, file input, focusable scroll regions, all 12 column specs, and 4 sample rows', () => {
    const html = renderToStaticMarkup(<QuestionImportPanel />);

    expect(html).toContain('Tải file mẫu CSV (.csv)');
    expect(html).toContain('type="file"');
    expect(html).toContain('accept=".csv,text/csv"');
    expect(html).toContain(QUESTION_IMPORT_TEMPLATE_FILENAME);
    expect(html).toContain('role="region"');
    expect(html).toContain('tabindex="0"');

    for (const col of QUESTION_IMPORT_COLUMNS) {
      expect(html).toContain(col.key);
      expect(html).toContain(escapeHtml(col.label));
    }

    for (const row of QUESTION_IMPORT_SAMPLE_ROWS) {
      expect(html).toContain(row.ma_cau);
      expect(html).toContain(escapeHtml(row.chuyen_de));
      expect(html).toContain(`>${row.phan}<`);
    }
  });

  it('renders mixed valid and invalid rows with line numbers, Vietnamese reasons, filter counts, and error summary alert', () => {
    const csv = [
      'ma_cau,phan,loi_gai,chuyen_de,noi_dung,phuong_an_a,phuong_an_b,dap_an',
      'Q1,math,note,Đại số,Tính $1 + 1$,1,2,B',
      'Q2,sai_mon,note,Đại số,Câu hỏi lỗi,1,2,D',
      'Q3,math,note,Đại số,Câu thừa cột,1,2,A,extra_val',
    ].join('\n');
    const result = parseQuestionImportCsv(csv);

    const html = renderToStaticMarkup(
      <QuestionImportPanel initialPreview={{ fileName: 'loi.csv', result }} />,
    );

    expect(html).toContain('role="alert"');
    expect(html).toContain('tabindex="-1"');
    expect(html).toContain('role="note"');
    expect(html).toContain('loi.csv');
    expect(html).toContain('aria-pressed="true">Tất cả (3)');
    expect(html).toContain('aria-pressed="false">Hợp lệ (1)');
    expect(html).toContain('aria-pressed="false">Có lỗi (2)');
    expect(html).toContain('Dòng 2');
    expect(html).toContain('Dòng 3');
    expect(html).toContain('Dòng 4');
    expect(html).toContain('Đạt kiểm tra định dạng');
    expect(html).toContain('Phần thi:');
    expect(html).toContain('Đáp án:');
    expect(html).toContain('Dòng dữ liệu:');
    expect(html).toContain('loi_gai');
  });

  it('renders clean success status after errors are fixed and file is re-uploaded', () => {
    const result = parseQuestionImportCsv(buildQuestionImportTemplateCsv());

    const html = renderToStaticMarkup(
      <QuestionImportPanel
        initialPreview={{ fileName: 'da-sua.csv', result }}
      />,
    );

    expect(html).not.toContain('role="alert"');
    expect(html).toContain('role="status"');
    expect(html).toContain('da-sua.csv');
    expect(html).toContain('hợp lệ hoàn toàn');
    expect(html).toContain('Hợp lệ (4)');
    expect(html).toContain('Có lỗi (0)');
  });

  it('renders file-level, header, and CSV syntax errors clearly', () => {
    const badHeader = parseQuestionImportCsv('ma_cau,phan\nQ1,math');
    const headerHtml = renderToStaticMarkup(
      <QuestionImportPanel
        initialPreview={{ fileName: 'thieu-cot.csv', result: badHeader }}
      />,
    );
    expect(headerHtml).toContain('role="alert"');
    expect(headerHtml).toContain('Thiếu cột bắt buộc');

    const badSyntax = parseQuestionImportCsv(
      'phan,chuyen_de,noi_dung,phuong_an_a,phuong_an_b,dap_an\nmath,Đại số,"chua dong,1,2,A',
    );
    const syntaxHtml = renderToStaticMarkup(
      <QuestionImportPanel
        initialPreview={{ fileName: 'cu-phap.csv', result: badSyntax }}
      />,
    );
    expect(syntaxHtml).toContain('role="alert"');
    expect(syntaxHtml).toContain('Dấu ngoặc kép chưa được đóng');

    const fileErrHtml = renderToStaticMarkup(
      <QuestionImportPanel
        initialPreview={{
          fileName: 'qua-lon.csv',
          result: {
            headerErrors: [],
            syntaxErrors: [],
            unknownHeaders: [],
            rows: [],
            validCount: 0,
            invalidCount: 0,
          },
          fileError: 'Tệp vượt quá giới hạn 2 MB.',
        }}
      />,
    );
    expect(fileErrHtml).toContain('role="alert"');
    expect(fileErrHtml).toContain('vượt quá giới hạn 2 MB');
  });
});
