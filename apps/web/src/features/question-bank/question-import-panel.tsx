import {
  buildQuestionImportTemplateCsv,
  QUESTION_IMPORT_COLUMNS,
  QUESTION_IMPORT_SAMPLE_ROWS,
  QUESTION_IMPORT_SUBJECT_LABELS,
  QUESTION_IMPORT_TEMPLATE_FILENAME,
  type QuestionImportColumnKey,
  type QuestionImportParsedRow,
} from '@vact/contracts';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Icon } from '../../components/icon';
import {
  parseQuestionImportCsv,
  type QuestionImportParseResult,
} from './question-import-csv';
import { difficultyLabels } from './question-preview-types';

export const MAX_IMPORT_CSV_BYTES = 2 * 1024 * 1024;

export type ImportPreviewState = {
  fileName: string;
  result: QuestionImportParseResult;
  fileError?: string | null;
};

export type ImportRowFilter = 'all' | 'valid' | 'invalid';

const COLUMN_LABELS: Record<QuestionImportColumnKey | 'row', string> = {
  ...Object.fromEntries(
    QUESTION_IMPORT_COLUMNS.map((col) => [col.key, col.label]),
  ),
  row: 'Dòng dữ liệu',
} as Record<QuestionImportColumnKey | 'row', string>;

const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;

export function downloadQuestionImportCsvTemplate(): void {
  const csv = buildQuestionImportTemplateCsv({ includeBom: true });
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = QUESTION_IMPORT_TEMPLATE_FILENAME;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

function emptyParseResult(): QuestionImportParseResult {
  return {
    headerErrors: [],
    syntaxErrors: [],
    unknownHeaders: [],
    rows: [],
    validCount: 0,
    invalidCount: 0,
  };
}

function hasBlockingErrors(preview: ImportPreviewState): boolean {
  return Boolean(
    preview.fileError ||
    preview.result.headerErrors.length > 0 ||
    preview.result.syntaxErrors.length > 0 ||
    preview.result.invalidCount > 0,
  );
}

function summarizeRowSubject(row: QuestionImportParsedRow): string {
  if (row.draft) {
    return QUESTION_IMPORT_SUBJECT_LABELS[row.draft.subjectCode];
  }
  return row.raw.phan || '—';
}

/**
 * Bulk question import workspace (T028.1 + T028.3): lets teachers download the
 * Excel-friendly CSV template, upload a CSV file parsed strictly in the browser,
 * inspect valid/invalid rows with line numbers and Vietnamese field-level error
 * messages, and re-upload after fixing errors.
 */
export function QuestionImportPanel({
  initialPreview = null,
}: {
  initialPreview?: ImportPreviewState | null;
} = {}) {
  const [preview, setPreview] = useState<ImportPreviewState | null>(
    initialPreview,
  );
  const [filter, setFilter] = useState<ImportRowFilter>('all');
  const [reading, setReading] = useState(false);
  const [loadVersion, setLoadVersion] = useState(0);
  const errorSummaryRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (preview && hasBlockingErrors(preview) && loadVersion > 0) {
      errorSummaryRef.current?.focus();
    }
  }, [preview, loadVersion]);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Reset input value so re-selecting the exact same edited file triggers onChange.
    event.target.value = '';
    if (!file) return;

    setFilter('all');
    if (!/\.csv$/i.test(file.name)) {
      setPreview({
        fileName: file.name,
        result: emptyParseResult(),
        fileError: `Tệp "${file.name}" không phải định dạng .csv. Hãy xuất tệp CSV UTF-8 rồi thử lại.`,
      });
      setLoadVersion((v) => v + 1);
      return;
    }

    if (file.size > MAX_IMPORT_CSV_BYTES) {
      setPreview({
        fileName: file.name,
        result: emptyParseResult(),
        fileError: `Tệp "${file.name}" vượt quá giới hạn 2 MB. Hãy tách nhỏ tệp CSV rồi thử lại.`,
      });
      setLoadVersion((v) => v + 1);
      return;
    }

    setReading(true);
    try {
      const buffer = await file.arrayBuffer();
      const text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
      const result = parseQuestionImportCsv(text);
      setPreview({ fileName: file.name, result, fileError: null });
    } catch {
      setPreview({
        fileName: file.name,
        result: emptyParseResult(),
        fileError: `Không thể giải mã tệp "${file.name}" theo chuẩn UTF-8. Hãy lưu tệp dưới dạng CSV UTF-8 rồi thử lại.`,
      });
    } finally {
      setReading(false);
      setLoadVersion((v) => v + 1);
    }
  };

  const handleClearPreview = () => {
    setPreview(null);
    setFilter('all');
    fileInputRef.current?.focus();
  };

  const visibleRows = preview
    ? preview.result.rows.filter((row) =>
        filter === 'all' ? true : row.status === filter,
      )
    : [];
  const blockingErrors = preview ? hasBlockingErrors(preview) : false;
  const allValid = Boolean(
    preview && !blockingErrors && preview.result.rows.length > 0,
  );

  return (
    <div className="stack question-import-panel">
      <section className="card stack" aria-label="Tải tệp CSV để xem trước">
        <div className="between wrap">
          <div className="stack" style={{ gap: '4px' }}>
            <h2>Kiểm tra &amp; xem trước tệp CSV</h2>
            <p className="muted small">
              Chọn tệp CSV (tối đa 2 MB, mã UTF-8) để kiểm tra từng dòng ngay
              trên trình duyệt. Sau khi sửa tệp, bạn có thể chọn lại chính tệp
              đó để kiểm tra ngay.
            </p>
          </div>
          <button
            type="button"
            className="button primary"
            onClick={downloadQuestionImportCsvTemplate}
          >
            <Icon name="fileText" size={16} />
            <span>Tải file mẫu CSV (.csv)</span>
          </button>
        </div>

        <div className="question-import-upload-box">
          <label
            htmlFor="question-import-csv-input"
            className="question-import-upload-label"
          >
            <strong>Chọn tệp CSV để kiểm tra</strong>
            <span className="small muted">
              Chấp nhận tệp .csv (mẫu {QUESTION_IMPORT_TEMPLATE_FILENAME}), xử
              lý tại trình duyệt để phù hợp giới hạn Workers Free.
            </span>
          </label>
          <div className="row wrap">
            <input
              ref={fileInputRef}
              id="question-import-csv-input"
              type="file"
              accept=".csv,text/csv"
              className="question-import-file-input"
              disabled={reading}
              onChange={(event) => void handleFileChange(event)}
            />
            {preview && (
              <button
                type="button"
                className="button small"
                onClick={handleClearPreview}
                disabled={reading}
              >
                <Icon name="x" size={16} />
                <span>Xóa tệp / Chọn tệp khác</span>
              </button>
            )}
          </div>
          {reading && (
            <p className="small muted" role="status">
              Đang đọc và kiểm tra tệp CSV…
            </p>
          )}
        </div>

        {preview && blockingErrors && (
          <div
            ref={errorSummaryRef}
            className="question-import-summary is-error"
            role="alert"
            tabIndex={-1}
          >
            <div className="row">
              <Icon name="alert" size={18} />
              <strong>
                Phát hiện vấn đề trong tệp &ldquo;{preview.fileName}&rdquo;
              </strong>
            </div>
            <ul className="question-import-issue-list">
              {preview.fileError && <li>{preview.fileError}</li>}
              {preview.result.syntaxErrors.map((msg, idx) => (
                <li key={`syntax-${idx}`}>{msg}</li>
              ))}
              {preview.result.headerErrors.map((msg, idx) => (
                <li key={`header-${idx}`}>{msg}</li>
              ))}
              {preview.result.invalidCount > 0 && (
                <li>
                  Có <strong>{preview.result.invalidCount}</strong> dòng chưa
                  hợp lệ trên tổng số{' '}
                  <strong>{preview.result.rows.length}</strong> dòng. Hãy sửa
                  các lỗi bên dưới rồi tải lại tệp CSV.
                </li>
              )}
            </ul>
          </div>
        )}

        {preview && preview.result.unknownHeaders.length > 0 && (
          <div className="question-import-summary is-warning" role="note">
            <div className="row">
              <Icon name="alert" size={16} />
              <span>
                Các cột không nhận diện được sẽ bị bỏ qua:{' '}
                <strong>{preview.result.unknownHeaders.join(', ')}</strong>. Hãy
                kiểm tra lại chính tả tiêu đề cột nếu bạn muốn nhập dữ liệu các
                cột này.
              </span>
            </div>
          </div>
        )}

        {preview && allValid && (
          <div className="question-import-summary is-success" role="status">
            <div className="row">
              <Icon name="check" size={18} />
              <span>
                Tệp &ldquo;{preview.fileName}&rdquo; hợp lệ hoàn toàn:{' '}
                <strong>{preview.result.validCount}</strong> dòng sẵn sàng để
                tạo bản nháp.
              </span>
            </div>
          </div>
        )}

        {preview && preview.result.rows.length > 0 && (
          <div className="stack">
            <div className="between wrap">
              <h3>Xem trước từng dòng ({preview.result.rows.length})</h3>
              <div
                className="tabs"
                role="group"
                aria-label="Lọc dòng xem trước nhập CSV"
              >
                <button
                  type="button"
                  aria-pressed={filter === 'all'}
                  onClick={() => setFilter('all')}
                >
                  Tất cả ({preview.result.rows.length})
                </button>
                <button
                  type="button"
                  aria-pressed={filter === 'valid'}
                  onClick={() => setFilter('valid')}
                >
                  Hợp lệ ({preview.result.validCount})
                </button>
                <button
                  type="button"
                  aria-pressed={filter === 'invalid'}
                  onClick={() => setFilter('invalid')}
                >
                  Có lỗi ({preview.result.invalidCount})
                </button>
              </div>
            </div>

            {visibleRows.length === 0 ? (
              <p className="muted small" role="status">
                Không có dòng nào phù hợp bộ lọc hiện tại.
              </p>
            ) : (
              <div
                className="question-import-table-wrap"
                role="region"
                aria-label="Bảng xem trước và lỗi từng dòng CSV"
                tabIndex={0}
              >
                <table className="question-import-table">
                  <thead>
                    <tr>
                      <th scope="col">Dòng</th>
                      <th scope="col">Trạng thái</th>
                      <th scope="col">Phần &amp; Chuyên đề</th>
                      <th scope="col">Nội dung &amp; Đáp án</th>
                      <th scope="col">Chi tiết kiểm tra</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.map((row) => {
                      const isValid = row.status === 'valid';
                      const answerLetter = row.draft
                        ? OPTION_LETTERS[row.draft.correctOptionIndex - 1]
                        : undefined;
                      return (
                        <tr
                          key={row.rowNumber}
                          className={
                            isValid
                              ? 'question-import-row is-valid'
                              : 'question-import-row is-invalid'
                          }
                        >
                          <td className="exam-numeric">
                            <strong>Dòng {row.rowNumber}</strong>
                            {row.raw.ma_cau && (
                              <div className="small muted">
                                <code className="question-import-code">
                                  {row.raw.ma_cau}
                                </code>
                              </div>
                            )}
                          </td>
                          <td>
                            <span
                              className={
                                isValid ? 'badge success' : 'badge danger'
                              }
                            >
                              <Icon
                                name={isValid ? 'check' : 'alert'}
                                size={14}
                              />
                              <span>{isValid ? 'Hợp lệ' : 'Lỗi'}</span>
                            </span>
                          </td>
                          <td className="small">
                            <div>
                              <strong>{summarizeRowSubject(row)}</strong>
                            </div>
                            <div className="muted">
                              {row.draft?.topicLabel ||
                                row.raw.chuyen_de ||
                                '—'}
                            </div>
                            <div className="row wrap">
                              {row.draft?.difficulty && (
                                <span className="badge muted">
                                  {difficultyLabels[row.draft.difficulty]}
                                </span>
                              )}
                              {row.draft?.groupCode && (
                                <span className="badge muted">
                                  Nhóm: {row.draft.groupCode}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="small">
                            <p className="question-import-excerpt">
                              {row.draft?.content || row.raw.noi_dung || '—'}
                            </p>
                            {row.draft && (
                              <div className="muted">
                                {row.draft.options.length} phương án · Đáp án:{' '}
                                <strong>{answerLetter}</strong>
                              </div>
                            )}
                          </td>
                          <td className="small">
                            {isValid ? (
                              <span className="question-import-ok-text">
                                Đạt kiểm tra định dạng
                              </span>
                            ) : (
                              <ul className="question-import-issue-list is-row">
                                {row.issues.map((issue, idx) => (
                                  <li
                                    key={`${row.rowNumber}-${issue.field}-${idx}`}
                                  >
                                    <strong>
                                      {COLUMN_LABELS[issue.field]}:
                                    </strong>{' '}
                                    {issue.message}
                                  </li>
                                ))}
                              </ul>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      <section className="card stack" aria-label="Mô tả các cột CSV">
        <h2>Cấu trúc {QUESTION_IMPORT_COLUMNS.length} cột chuẩn</h2>
        <div
          className="question-import-table-wrap"
          role="region"
          aria-label="Bảng mô tả 12 cột CSV chuẩn"
          tabIndex={0}
        >
          <table className="question-import-table">
            <thead>
              <tr>
                <th scope="col">Tên cột</th>
                <th scope="col">Nhãn tiếng Việt</th>
                <th scope="col">Bắt buộc</th>
                <th scope="col">Quy ước &amp; giá trị hợp lệ</th>
                <th scope="col">Ví dụ</th>
              </tr>
            </thead>
            <tbody>
              {QUESTION_IMPORT_COLUMNS.map((col) => (
                <tr key={col.key}>
                  <td>
                    <code className="question-import-code">{col.key}</code>
                  </td>
                  <td>
                    <strong>{col.label}</strong>
                  </td>
                  <td>
                    <span
                      className={col.required ? 'badge danger' : 'badge muted'}
                    >
                      {col.required ? 'Bắt buộc' : 'Tùy chọn'}
                    </span>
                  </td>
                  <td className="small">{col.description}</td>
                  <td className="small muted">{col.example}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card stack" aria-label="Xem trước dữ liệu mẫu">
        <h2>Xem trước {QUESTION_IMPORT_SAMPLE_ROWS.length} dòng mẫu</h2>
        <div
          className="question-import-table-wrap"
          role="region"
          aria-label="Bảng xem trước 4 dòng mẫu"
          tabIndex={0}
        >
          <table className="question-import-table">
            <thead>
              <tr>
                <th scope="col">Mã câu</th>
                <th scope="col">Phần</th>
                <th scope="col">Chuyên đề</th>
                <th scope="col">Độ khó</th>
                <th scope="col">Nội dung</th>
                <th scope="col">Đáp án</th>
                <th scope="col">Nhóm</th>
              </tr>
            </thead>
            <tbody>
              {QUESTION_IMPORT_SAMPLE_ROWS.map((row) => (
                <tr key={row.ma_cau}>
                  <td>
                    <code className="question-import-code">{row.ma_cau}</code>
                  </td>
                  <td>
                    <span className="badge muted">{row.phan}</span>
                  </td>
                  <td className="small">{row.chuyen_de}</td>
                  <td className="small">{row.do_kho || '—'}</td>
                  <td className="small">{row.noi_dung}</td>
                  <td>
                    <span className="badge success">{row.dap_an}</span>
                  </td>
                  <td className="small muted">{row.nhom || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
