import {
  buildQuestionImportTemplateCsv,
  QUESTION_IMPORT_COLUMNS,
  QUESTION_IMPORT_SAMPLE_ROWS,
  QUESTION_IMPORT_TEMPLATE_FILENAME,
} from '@vact/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  importQuestionDrafts,
  questionImportErrorMessage,
  QuestionRequestError,
} from './question-api';
import { parseQuestionImportCsv } from './question-import-csv';
import {
  buildQuestionImportTemplateDocx,
  parseQuestionImportDocx,
  QUESTION_IMPORT_DOCX_TEMPLATE_FILENAME,
} from './question-import-docx';
import {
  buildQuestionImportTemplateXlsx,
  parseQuestionImportXlsx,
  QUESTION_IMPORT_XLSX_TEMPLATE_FILENAME,
} from './question-import-xlsx';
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
    expect(html).toContain('Tải file mẫu Excel (.xlsx)');
    expect(html).toContain('Tải file mẫu Word (.docx)');
    expect(html).toContain('type="file"');
    expect(html).toContain(
      'accept=".csv,.xlsx,.docx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.wordprocessingml.document"',
    );
    expect(html).toContain(QUESTION_IMPORT_TEMPLATE_FILENAME);
    expect(html).toContain(QUESTION_IMPORT_XLSX_TEMPLATE_FILENAME);
    expect(html).toContain(QUESTION_IMPORT_DOCX_TEMPLATE_FILENAME);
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
          fileName: 'qua-lon.docx',
          sourceFormat: 'docx',
          result: {
            headerErrors: [],
            syntaxErrors: [],
            unknownHeaders: [],
            rows: [],
            validCount: 0,
            invalidCount: 0,
          },
          fileError: 'Tệp "qua-lon.docx" vượt quá giới hạn 5 MB.',
        }}
      />,
    );
    expect(fileErrHtml).toContain('role="alert"');
    expect(fileErrHtml).toContain('vượt quá giới hạn 5 MB');

    const corruptDocxHtml = renderToStaticMarkup(
      <QuestionImportPanel
        initialPreview={{
          fileName: 'hong.docx',
          sourceFormat: 'docx',
          result: {
            headerErrors: [],
            syntaxErrors: [],
            unknownHeaders: [],
            rows: [],
            validCount: 0,
            invalidCount: 0,
          },
          fileError:
            'Không thể đọc tệp Word "hong.docx". Hãy kiểm tra tệp đúng định dạng .docx và không đặt mật khẩu.',
        }}
      />,
    );
    expect(corruptDocxHtml).toContain('role="alert"');
    expect(corruptDocxHtml).toContain('đúng định dạng .docx');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('lists detected duplicates with pre-checked skip checkboxes and excludes them from import count', () => {
    const csv = [
      'phan,chuyen_de,noi_dung,phuong_an_a,phuong_an_b,dap_an',
      'math,Đại số,"Tính   $1 + 1$?",1,2,B',
      'math,Đại số,"tính $1 + 1$?",1,2,B',
      'math,Đại số,"Tính $1 + 2$?",2,3,B',
    ].join('\n');
    const result = parseQuestionImportCsv(csv);

    const html = renderToStaticMarkup(
      <QuestionImportPanel initialPreview={{ fileName: 'dup.csv', result }} />,
    );

    expect(html).toContain('Phát hiện 1 câu có nội dung trùng lặp chuẩn hóa');
    expect(html).toContain('Bỏ qua dòng 3');
    expect(html).toContain('trùng nội dung chuẩn hóa với dòng 2 trong tệp');
    expect(html).toContain('checked=""');
    expect(html).toContain('Sẽ bỏ qua');
    expect(html).toContain('Nhập bản nháp (2 câu)');
    expect(html).toContain('Đạt kiểm tra định dạng');
  });

  it('flags duplicates against existing questions, handles all-skipped state, and warns when existing list failed', () => {
    const csv = [
      'phan,chuyen_de,noi_dung,phuong_an_a,phuong_an_b,dap_an',
      'math,Đại số,"Câu đã có",1,2,A',
    ].join('\n');
    const result = parseQuestionImportCsv(csv);

    const existingHtml = renderToStaticMarkup(
      <QuestionImportPanel
        initialPreview={{ fileName: 'existing.csv', result }}
        existingQuestions={[
          {
            questionId: '00000000-0000-4000-8000-000000002859',
            subjectCode: 'math',
            content: '  câu   đã   có  ',
          },
        ]}
      />,
    );
    expect(existingHtml).toContain('trùng với câu hỏi đã có trong ngân hàng');
    expect(existingHtml).toContain('mọi câu đều đang được chọn bỏ qua');
    expect(existingHtml).toContain('Nhập bản nháp (0 câu)');
    expect(existingHtml).toContain('disabled=""');

    const errorListHtml = renderToStaticMarkup(
      <QuestionImportPanel
        initialPreview={{ fileName: 'warn.csv', result }}
        existingQuestionsStatus="error"
      />,
    );
    expect(errorListHtml).toContain('Chưa tải được ngân hàng câu hỏi hiện có');

    expect(
      questionImportErrorMessage(new QuestionRequestError('forbidden')),
    ).toContain('không có quyền');
    expect(
      questionImportErrorMessage(new QuestionRequestError('invalid')),
    ).toContain('chưa hợp lệ');
  });

  it('posts validated items to /api/v1/admin/questions/import with bearer token', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      Response.json(
        {
          jobId: '00000000-0000-4000-8000-000000002851',
          replayed: false,
          totalRows: 1,
          createdCount: 1,
          skippedCount: 0,
          createdQuestionIds: ['00000000-0000-4000-8000-000000002852'],
          skippedRowNumbers: [],
        },
        { status: 201 },
      ),
    );

    const body = {
      idempotencyKey: 'import-test-key',
      fileName: 'valid.csv',
      sourceFormat: 'csv' as const,
      items: [
        {
          rowNumber: 2,
          externalCode: null,
          subjectCode: 'math' as const,
          topicLabel: 'Đại số',
          difficulty: 'easy' as const,
          content: 'Tính $1 + 1$.',
          options: ['1', '2'],
          correctOptionIndex: 2,
          explanation: null,
          groupCode: null,
        },
      ],
    };

    const res = await importQuestionDrafts(body, async () => 'teacher-token');
    expect(res.createdCount).toBe(1);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/admin/questions/import',
      expect.objectContaining({
        method: 'POST',
        headers: {
          Authorization: 'Bearer teacher-token',
          'Content-Type': 'application/json',
        },
      }),
    );

    const xlsxBytes = buildQuestionImportTemplateXlsx();
    const copy = new Uint8Array(xlsxBytes.byteLength);
    copy.set(xlsxBytes);
    const xlsxResult = await parseQuestionImportXlsx(copy.buffer);
    const xlsxHtml = renderToStaticMarkup(
      <QuestionImportPanel
        initialPreview={{
          fileName: QUESTION_IMPORT_XLSX_TEMPLATE_FILENAME,
          sourceFormat: 'xlsx',
          result: xlsxResult,
        }}
      />,
    );
    expect(xlsxHtml).toContain(QUESTION_IMPORT_XLSX_TEMPLATE_FILENAME);
    expect(xlsxHtml).toContain('hợp lệ hoàn toàn');
    expect(xlsxHtml).toContain('Nhập bản nháp (4 câu)');
  });

  it('forwards sourceFormat xlsx to the import API', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      Response.json(
        {
          jobId: '00000000-0000-4000-8000-000000002861',
          replayed: false,
          totalRows: 1,
          createdCount: 1,
          skippedCount: 0,
          createdQuestionIds: ['00000000-0000-4000-8000-000000002862'],
          skippedRowNumbers: [],
        },
        { status: 201 },
      ),
    );

    await importQuestionDrafts(
      {
        idempotencyKey: 'import-xlsx-key',
        fileName: QUESTION_IMPORT_XLSX_TEMPLATE_FILENAME,
        sourceFormat: 'xlsx',
        items: [
          {
            rowNumber: 2,
            externalCode: null,
            subjectCode: 'math',
            topicLabel: 'Đại số',
            difficulty: 'easy',
            content: 'Tính $1 + 1$.',
            options: ['1', '2'],
            correctOptionIndex: 2,
            explanation: null,
            groupCode: null,
          },
        ],
      },
      async () => 'teacher-token',
    );

    const requestInit = fetchMock.mock.calls[0]?.[1];
    const parsedBody = JSON.parse(String(requestInit?.body)) as {
      sourceFormat: string;
    };
    expect(parsedBody.sourceFormat).toBe('xlsx');
  });

  it('previews 5 valid DOCX template questions and forwards sourceFormat docx', async () => {
    const docxBytes = buildQuestionImportTemplateDocx();
    const copy = new Uint8Array(docxBytes.byteLength);
    copy.set(docxBytes);
    const docxResult = await parseQuestionImportDocx(copy.buffer);
    const docxHtml = renderToStaticMarkup(
      <QuestionImportPanel
        initialPreview={{
          fileName: QUESTION_IMPORT_DOCX_TEMPLATE_FILENAME,
          sourceFormat: 'docx',
          result: docxResult,
        }}
      />,
    );
    expect(docxHtml).toContain(QUESTION_IMPORT_DOCX_TEMPLATE_FILENAME);
    expect(docxHtml).toContain('hợp lệ hoàn toàn');
    expect(docxHtml).toContain('Nhập bản nháp (5 câu)');

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      Response.json(
        {
          jobId: '00000000-0000-4000-8000-000000002871',
          replayed: false,
          totalRows: 1,
          createdCount: 1,
          skippedCount: 0,
          createdQuestionIds: ['00000000-0000-4000-8000-000000002872'],
          skippedRowNumbers: [],
        },
        { status: 201 },
      ),
    );

    await importQuestionDrafts(
      {
        idempotencyKey: 'import-docx-key',
        fileName: QUESTION_IMPORT_DOCX_TEMPLATE_FILENAME,
        sourceFormat: 'docx',
        items: [
          {
            rowNumber: 1,
            externalCode: 'VI-001',
            subjectCode: 'vi',
            topicLabel: 'Đọc hiểu văn bản',
            difficulty: 'easy',
            content: 'Câu hỏi mẫu từ Word.',
            options: ['A', 'B'],
            correctOptionIndex: 1,
            explanation: null,
            groupCode: 'NHOM-TV-01',
          },
        ],
      },
      async () => 'teacher-token',
    );

    const requestInit = fetchMock.mock.calls[0]?.[1];
    const parsedBody = JSON.parse(String(requestInit?.body)) as {
      sourceFormat: string;
    };
    expect(parsedBody.sourceFormat).toBe('docx');
  });
});
