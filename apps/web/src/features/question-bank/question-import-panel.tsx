import {
  buildQuestionImportTemplateCsv,
  detectQuestionImportDuplicates,
  QUESTION_IMPORT_COLUMNS,
  QUESTION_IMPORT_SAMPLE_ROWS,
  QUESTION_IMPORT_SUBJECT_LABELS,
  QUESTION_IMPORT_TEMPLATE_FILENAME,
  type ExistingQuestionFingerprintInput,
  type ImportQuestionDraftsResponse,
  type QuestionImportColumnKey,
  type QuestionImportParsedRow,
  type QuestionImportSourceFormat,
} from '@vact/contracts';
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Icon } from '../../components/icon';
import {
  importQuestionDrafts,
  questionImportErrorMessage,
} from './question-api';
import {
  parseQuestionImportCsv,
  type QuestionImportParseResult,
} from './question-import-csv';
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
import { difficultyLabels } from './question-preview-types';

export const MAX_IMPORT_CSV_BYTES = 2 * 1024 * 1024;
export const MAX_IMPORT_OOXML_BYTES = 5 * 1024 * 1024;
export const MAX_IMPORT_BATCH_ITEMS = 500;

export type ImportPreviewState = {
  fileName: string;
  sourceFormat?: QuestionImportSourceFormat;
  result: QuestionImportParseResult;
  fileError?: string | null;
  idempotencyKey?: string;
};

export type ImportRowFilter = 'all' | 'valid' | 'invalid';

const COLUMN_LABELS: Record<QuestionImportColumnKey | 'row', string> = {
  ...Object.fromEntries(
    QUESTION_IMPORT_COLUMNS.map((col) => [col.key, col.label]),
  ),
  row: 'Dòng dữ liệu',
} as Record<QuestionImportColumnKey | 'row', string>;

const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

export function downloadQuestionImportCsvTemplate(): void {
  const csv = buildQuestionImportTemplateCsv({ includeBom: true });
  triggerBlobDownload(
    new Blob([csv], { type: 'text/csv;charset=utf-8;' }),
    QUESTION_IMPORT_TEMPLATE_FILENAME,
  );
}

export function downloadQuestionImportXlsxTemplate(): void {
  const bytes = buildQuestionImportTemplateXlsx();
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  triggerBlobDownload(
    new Blob([copy.buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    QUESTION_IMPORT_XLSX_TEMPLATE_FILENAME,
  );
}

export function downloadQuestionImportDocxTemplate(): void {
  const bytes = buildQuestionImportTemplateDocx();
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  triggerBlobDownload(
    new Blob([copy.buffer], {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    }),
    QUESTION_IMPORT_DOCX_TEMPLATE_FILENAME,
  );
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

function createIdempotencyKey(): string {
  return typeof globalThis.crypto?.randomUUID === 'function'
    ? `import-${globalThis.crypto.randomUUID()}`
    : `import-${Date.now()}`;
}

/**
 * Derives a stable <=128-char idempotency key from the preview base key and
 * exact set of selected row numbers so network retries replay safely while
 * changing the skip selection produces a fresh import key.
 */
function deriveBatchIdempotencyKey(
  baseKey: string,
  rowNumbers: readonly number[],
): string {
  const spec = rowNumbers.join(',');
  let hash = 2166136261;
  for (let i = 0; i < spec.length; i += 1) {
    hash ^= spec.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const tag = (hash >>> 0).toString(16).padStart(8, '0');
  return `${baseKey.slice(0, 100)}-${rowNumbers.length}-${tag}`;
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
 * Bulk question import workspace (T028.1 + T028.3 + T028.5): lets teachers
 * download the Excel-friendly CSV template, validate rows in the browser,
 * inspect normalized duplicates to skip before creation, and submit validated
 * rows to the idempotent draft import endpoint.
 */
export function QuestionImportPanel({
  initialPreview = null,
  existingQuestions = [],
  existingQuestionsStatus = 'ready',
  onImported,
}: {
  initialPreview?: ImportPreviewState | null;
  existingQuestions?: readonly ExistingQuestionFingerprintInput[];
  existingQuestionsStatus?: 'loading' | 'ready' | 'error';
  onImported?: (result: ImportQuestionDraftsResponse) => void;
} = {}) {
  const [preview, setPreview] = useState<ImportPreviewState | null>(
    initialPreview,
  );
  const [filter, setFilter] = useState<ImportRowFilter>('all');
  const [reading, setReading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] =
    useState<ImportQuestionDraftsResponse | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [loadVersion, setLoadVersion] = useState(0);
  // Track only rows the user explicitly unchecked so newly loaded existing
  // questions automatically default to "skip" without overwriting overrides.
  const [keptOverrideRows, setKeptOverrideRows] = useState<Set<number>>(
    () => new Set(),
  );
  const baseKeyRef = useRef<string>(
    initialPreview?.idempotencyKey ?? createIdempotencyKey(),
  );
  const errorSummaryRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const duplicateReport = useMemo(
    () =>
      preview
        ? detectQuestionImportDuplicates(preview.result.rows, existingQuestions)
        : { duplicateRowNumbers: [], byRowNumber: {}, count: 0 },
    [preview, existingQuestions],
  );

  const skippedRows = useMemo(() => {
    const next = new Set<number>();
    for (const rowNumber of duplicateReport.duplicateRowNumbers) {
      if (!keptOverrideRows.has(rowNumber)) {
        next.add(rowNumber);
      }
    }
    return next;
  }, [duplicateReport, keptOverrideRows]);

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
    setImportResult(null);
    setImportError(null);
    setKeptOverrideRows(new Set());
    const idempotencyKey = createIdempotencyKey();
    baseKeyRef.current = idempotencyKey;

    const isCsv = /\.csv$/i.test(file.name);
    const isXlsx = /\.xlsx$/i.test(file.name);
    const isDocx = /\.docx$/i.test(file.name);
    if (!isCsv && !isXlsx && !isDocx) {
      setPreview({
        fileName: file.name,
        sourceFormat: 'csv',
        result: emptyParseResult(),
        fileError: `Tệp "${file.name}" không đúng định dạng (.csv, .xlsx hoặc .docx). Hãy tải tệp mẫu rồi thử lại.`,
        idempotencyKey,
      });
      setLoadVersion((v) => v + 1);
      return;
    }

    const sourceFormat: QuestionImportSourceFormat = isDocx
      ? 'docx'
      : isXlsx
        ? 'xlsx'
        : 'csv';
    const maxBytes = isCsv ? MAX_IMPORT_CSV_BYTES : MAX_IMPORT_OOXML_BYTES;
    const maxLabel = isCsv ? '2 MB' : '5 MB';
    if (file.size > maxBytes) {
      setPreview({
        fileName: file.name,
        sourceFormat,
        result: emptyParseResult(),
        fileError: `Tệp "${file.name}" vượt quá giới hạn ${maxLabel}. Hãy tách nhỏ tệp rồi thử lại.`,
        idempotencyKey,
      });
      setLoadVersion((v) => v + 1);
      return;
    }

    setReading(true);
    try {
      const buffer = await file.arrayBuffer();
      if (baseKeyRef.current !== idempotencyKey) return;
      const result = isDocx
        ? await parseQuestionImportDocx(buffer)
        : isXlsx
          ? await parseQuestionImportXlsx(buffer)
          : parseQuestionImportCsv(
              new TextDecoder('utf-8', { fatal: true }).decode(buffer),
            );
      if (baseKeyRef.current !== idempotencyKey) return;
      setPreview({
        fileName: file.name,
        sourceFormat,
        result,
        fileError: null,
        idempotencyKey,
      });
    } catch {
      if (baseKeyRef.current !== idempotencyKey) return;
      setPreview({
        fileName: file.name,
        sourceFormat,
        result: emptyParseResult(),
        fileError: isDocx
          ? `Không thể đọc tệp Word "${file.name}". Hãy kiểm tra tệp đúng định dạng .docx và không đặt mật khẩu.`
          : isXlsx
            ? `Không thể đọc tệp Excel "${file.name}". Hãy kiểm tra tệp đúng định dạng .xlsx và không đặt mật khẩu.`
            : `Không thể giải mã tệp "${file.name}" theo chuẩn UTF-8. Hãy lưu tệp dưới dạng CSV UTF-8 rồi thử lại.`,
        idempotencyKey,
      });
    } finally {
      if (baseKeyRef.current === idempotencyKey) {
        setReading(false);
        setLoadVersion((v) => v + 1);
      }
    }
  };

  const handleClearPreview = () => {
    setPreview(null);
    setFilter('all');
    setKeptOverrideRows(new Set());
    setImportResult(null);
    setImportError(null);
    baseKeyRef.current = createIdempotencyKey();
    fileInputRef.current?.focus();
  };

  const handleToggleSkipRow = (rowNumber: number) => {
    setKeptOverrideRows((prev) => {
      const next = new Set(prev);
      if (next.has(rowNumber)) {
        next.delete(rowNumber);
      } else {
        next.add(rowNumber);
      }
      return next;
    });
  };

  const handleSkipAllDuplicates = () => {
    setKeptOverrideRows(new Set());
  };

  const handleKeepAllDuplicates = () => {
    setKeptOverrideRows(new Set(duplicateReport.duplicateRowNumbers));
  };

  const rowsToImport = preview
    ? preview.result.rows.filter(
        (row) =>
          row.status === 'valid' &&
          row.draft !== null &&
          !skippedRows.has(row.rowNumber),
      )
    : [];

  const exceedsBatchLimit = rowsToImport.length > MAX_IMPORT_BATCH_ITEMS;
  const blockingErrors = preview ? hasBlockingErrors(preview) : false;
  const allValid = Boolean(
    preview && !blockingErrors && preview.result.rows.length > 0,
  );
  const canImport = Boolean(
    preview &&
    !blockingErrors &&
    rowsToImport.length > 0 &&
    !exceedsBatchLimit &&
    !importing,
  );

  const handleImportDrafts = async () => {
    if (!preview || !canImport) return;
    setImporting(true);
    setImportError(null);
    setImportResult(null);
    const idempotencyKey = deriveBatchIdempotencyKey(
      preview.idempotencyKey ?? baseKeyRef.current,
      rowsToImport.map((row) => row.rowNumber),
    );

    try {
      const items = rowsToImport.map((row) => ({
        rowNumber: row.rowNumber,
        ...row.draft!,
      }));
      const response = await importQuestionDrafts({
        idempotencyKey,
        fileName: preview.fileName,
        sourceFormat: preview.sourceFormat ?? 'csv',
        items,
      });
      setImportResult(response);
      onImported?.(response);
    } catch (error) {
      setImportError(questionImportErrorMessage(error));
    } finally {
      setImporting(false);
    }
  };

  const visibleRows = preview
    ? preview.result.rows.filter((row) =>
        filter === 'all' ? true : row.status === filter,
      )
    : [];

  return (
    <div className="stack question-import-panel">
      <section className="card stack" aria-label="Tải tệp câu hỏi để xem trước">
        <div className="between wrap">
          <div className="stack" style={{ gap: '4px' }}>
            <h2>Kiểm tra &amp; xem trước tệp nhập (CSV / Excel / Word)</h2>
            <p className="muted small">
              Chọn tệp CSV (tối đa 2 MB, UTF-8), Excel .xlsx hoặc Word .docx
              (tối đa 5 MB) để kiểm tra từng dòng ngay trên trình duyệt. Sau khi
              sửa tệp, bạn có thể chọn lại chính tệp đó để kiểm tra ngay.
            </p>
          </div>
          <div className="row wrap">
            <button
              type="button"
              className="button primary"
              onClick={downloadQuestionImportCsvTemplate}
            >
              <Icon name="fileText" size={16} />
              <span>Tải file mẫu CSV (.csv)</span>
            </button>
            <button
              type="button"
              className="button"
              onClick={downloadQuestionImportXlsxTemplate}
            >
              <Icon name="fileText" size={16} />
              <span>Tải file mẫu Excel (.xlsx)</span>
            </button>
            <button
              type="button"
              className="button"
              onClick={downloadQuestionImportDocxTemplate}
            >
              <Icon name="fileText" size={16} />
              <span>Tải file mẫu Word (.docx)</span>
            </button>
          </div>
        </div>

        <div className="question-import-upload-box">
          <label
            htmlFor="question-import-csv-input"
            className="question-import-upload-label"
          >
            <strong>
              Chọn tệp CSV, Excel (.xlsx) hoặc Word (.docx) để kiểm tra
            </strong>
            <span className="small muted">
              Chấp nhận .csv ({QUESTION_IMPORT_TEMPLATE_FILENAME}), .xlsx (
              {QUESTION_IMPORT_XLSX_TEMPLATE_FILENAME}) hoặc .docx (
              {QUESTION_IMPORT_DOCX_TEMPLATE_FILENAME}), xử lý tại trình duyệt
              để phù hợp giới hạn Workers Free.
            </span>
          </label>
          <div className="row wrap">
            <input
              ref={fileInputRef}
              id="question-import-csv-input"
              type="file"
              accept=".csv,.xlsx,.docx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              className="question-import-file-input"
              disabled={reading || importing}
              onChange={(event) => void handleFileChange(event)}
            />
            {preview && (
              <button
                type="button"
                className="button small"
                onClick={handleClearPreview}
                disabled={reading || importing}
              >
                <Icon name="x" size={16} />
                <span>Xóa tệp / Chọn tệp khác</span>
              </button>
            )}
          </div>
          {reading && (
            <p className="small muted" role="status">
              Đang đọc và kiểm tra tệp câu hỏi…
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
                  các lỗi bên dưới rồi tải lại tệp.
                </li>
              )}
            </ul>
          </div>
        )}

        {preview && existingQuestionsStatus === 'error' && !importResult && (
          <div className="question-import-summary is-warning" role="note">
            <div className="row">
              <Icon name="alert" size={16} />
              <span>
                Chưa tải được ngân hàng câu hỏi hiện có để đối chiếu trùng trên
                trình duyệt. Máy chủ vẫn sẽ tự động bỏ qua câu trùng khi nhập.
              </span>
            </div>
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

        {preview && !importResult && duplicateReport.count > 0 && (
          <div
            className="question-import-summary is-warning"
            role="note"
            aria-label="Cảnh báo câu hỏi trùng lặp"
          >
            <div className="between wrap">
              <div className="row">
                <Icon name="alert" size={18} />
                <strong>
                  Phát hiện {duplicateReport.count} câu có nội dung trùng lặp
                  chuẩn hóa
                </strong>
              </div>
              <div className="row wrap">
                <button
                  type="button"
                  className="button small"
                  onClick={handleSkipAllDuplicates}
                  disabled={importing}
                >
                  Bỏ qua tất cả câu trùng
                </button>
                <button
                  type="button"
                  className="button small"
                  onClick={handleKeepAllDuplicates}
                  disabled={importing}
                >
                  Giữ tất cả
                </button>
              </div>
            </div>
            <p className="small">
              So sánh sau khi chuẩn hóa Unicode NFC, bỏ khoảng trắng thừa và hạ
              chữ thường theo từng phần thi. Lưu ý: nếu chọn giữ câu trùng, máy
              chủ vẫn tự động bỏ qua các câu trùng của chính bạn hoặc trùng
              trong cùng đợt nhập.
            </p>
            <ul className="question-import-dup-list">
              {duplicateReport.duplicateRowNumbers.map((rowNumber) => {
                const match = duplicateReport.byRowNumber[rowNumber]!;
                const checked = skippedRows.has(rowNumber);
                return (
                  <li key={rowNumber} className="question-import-dup-item">
                    <label className="row wrap">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={importing}
                        onChange={() => handleToggleSkipRow(rowNumber)}
                      />
                      <span>
                        <strong>Bỏ qua dòng {rowNumber}</strong> —{' '}
                        {match.reason === 'in_file'
                          ? `trùng nội dung chuẩn hóa với dòng ${match.matchedRowNumber} trong tệp`
                          : 'trùng với câu hỏi đã có trong ngân hàng'}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {preview && allValid && !importResult && (
          <div className="question-import-summary is-success" role="status">
            <div className="between wrap">
              <div className="row">
                <Icon name="check" size={18} />
                <span>
                  {exceedsBatchLimit
                    ? `Có ${rowsToImport.length} câu được chọn, vượt quá giới hạn ${MAX_IMPORT_BATCH_ITEMS} câu mỗi lần nhập.`
                    : rowsToImport.length === 0
                      ? `Tệp "${preview.fileName}" có ${preview.result.validCount} dòng đạt định dạng, nhưng mọi câu đều đang được chọn bỏ qua.`
                      : `Tệp "${preview.fileName}" hợp lệ hoàn toàn: ${preview.result.validCount} dòng đạt định dạng (${rowsToImport.length} câu sẽ nhập).`}
                </span>
              </div>
              <button
                type="button"
                className="button primary"
                disabled={!canImport}
                aria-busy={importing ? 'true' : undefined}
                onClick={() => void handleImportDrafts()}
              >
                <Icon name="check" size={16} />
                <span>
                  {importing
                    ? 'Đang nhập bản nháp…'
                    : `Nhập bản nháp (${rowsToImport.length} câu)`}
                </span>
              </button>
            </div>
          </div>
        )}

        {importResult && (
          <div className="question-import-summary is-success" role="status">
            <div className="row">
              <Icon name="check" size={18} />
              <span>
                {importResult.replayed
                  ? `Đã nhận lại kết quả phiên nhập trước (mã ${importResult.jobId}, không tạo trùng): ${importResult.createdCount} bản nháp đã tạo, ${importResult.skippedCount} dòng bỏ qua.`
                  : `Đã tạo ${importResult.createdCount} bản nháp mới, bỏ qua ${importResult.skippedCount} dòng trùng phía máy chủ.`}
              </span>
            </div>
          </div>
        )}

        {importError && (
          <div className="question-import-summary is-error" role="alert">
            <div className="row">
              <Icon name="alert" size={18} />
              <span>{importError}</span>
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
                aria-label="Lọc dòng xem trước nhập câu hỏi"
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
                aria-label="Bảng xem trước và lỗi từng dòng nhập câu hỏi"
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
                      const dupMatch = importResult
                        ? undefined
                        : duplicateReport.byRowNumber[row.rowNumber];
                      const isSkipped = Boolean(
                        dupMatch && skippedRows.has(row.rowNumber),
                      );
                      const answerLetter = row.draft
                        ? OPTION_LETTERS[row.draft.correctOptionIndex - 1]
                        : undefined;
                      return (
                        <tr
                          key={row.rowNumber}
                          className={
                            !isValid
                              ? 'question-import-row is-invalid'
                              : isSkipped
                                ? 'question-import-row is-skipped'
                                : 'question-import-row is-valid'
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
                            <div className="row wrap">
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
                              {dupMatch && (
                                <span className="badge warning">
                                  {isSkipped ? 'Sẽ bỏ qua' : 'Trùng lặp'}
                                </span>
                              )}
                            </div>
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
                            {!isValid ? (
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
                            ) : dupMatch ? (
                              <span className="question-import-dup-text">
                                {dupMatch.reason === 'in_file'
                                  ? `Trùng nội dung chuẩn hóa với dòng ${dupMatch.matchedRowNumber}`
                                  : 'Trùng với câu hỏi đã có trong ngân hàng'}
                                {isSkipped ? ' (đã chọn bỏ qua)' : ''}
                              </span>
                            ) : (
                              <span className="question-import-ok-text">
                                Đạt kiểm tra định dạng
                              </span>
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

      <section className="card stack" aria-label="Mô tả các cột nhập mẫu">
        <h2>Cấu trúc {QUESTION_IMPORT_COLUMNS.length} cột chuẩn</h2>
        <div
          className="question-import-table-wrap"
          role="region"
          aria-label="Bảng mô tả 12 cột chuẩn"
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
