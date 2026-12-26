import {
  normalizeImportText,
  QUESTION_IMPORT_COLUMNS,
  validateQuestionImportRows,
  type QuestionImportColumnKey,
  type QuestionImportParsedRow,
} from '@vact/contracts';

export const DEFAULT_MAX_IMPORT_ROWS = 500;

export type CsvRecord = {
  /** 1-based line number matching Microsoft Excel / spreadsheet editors. */
  rowNumber: number;
  fields: string[];
};

export type QuestionImportParseResult = {
  headerErrors: string[];
  syntaxErrors: string[];
  unknownHeaders: string[];
  rows: QuestionImportParsedRow[];
  validCount: number;
  invalidCount: number;
};

const HEADER_ALIASES: Record<string, QuestionImportColumnKey> = {
  ma_cau: 'ma_cau',
  'ma cau': 'ma_cau',
  'ma cau hoi': 'ma_cau',
  phan: 'phan',
  'phan thi': 'phan',
  mon: 'phan',
  'mon hoc': 'phan',
  chuyen_de: 'chuyen_de',
  'chuyen de': 'chuyen_de',
  do_kho: 'do_kho',
  'do kho': 'do_kho',
  noi_dung: 'noi_dung',
  'noi dung': 'noi_dung',
  'noi dung cau hoi': 'noi_dung',
  phuong_an_a: 'phuong_an_a',
  'phuong an a': 'phuong_an_a',
  phuong_an_b: 'phuong_an_b',
  'phuong an b': 'phuong_an_b',
  phuong_an_c: 'phuong_an_c',
  'phuong an c': 'phuong_an_c',
  phuong_an_d: 'phuong_an_d',
  'phuong an d': 'phuong_an_d',
  dap_an: 'dap_an',
  'dap an': 'dap_an',
  'dap an dung': 'dap_an',
  loi_giai: 'loi_giai',
  'loi giai': 'loi_giai',
  'giai thich': 'loi_giai',
  nhom: 'nhom',
  'ma nhom': 'nhom',
  'nhom du kien': 'nhom',
};

const REQUIRED_COLUMNS = QUESTION_IMPORT_COLUMNS.filter((col) => col.required);

export function normalizeImportHeader(
  rawHeader: string,
): QuestionImportColumnKey | null {
  const normalized = normalizeImportText(rawHeader.replace(/^\uFEFF/, ''));
  if (!normalized) return null;
  if (Object.prototype.hasOwnProperty.call(HEADER_ALIASES, normalized)) {
    return HEADER_ALIASES[normalized]!;
  }
  const underscored = normalized.replace(/\s+/g, '_');
  if (Object.prototype.hasOwnProperty.call(HEADER_ALIASES, underscored)) {
    return HEADER_ALIASES[underscored]!;
  }
  return null;
}

/**
 * Pure TypeScript RFC 4180 CSV parser designed to run in the browser so the
 * Cloudflare Worker never spends CPU parsing uploaded files (T028.2).
 *
 * Policy notes:
 * - Tracks exact 1-based starting line numbers even for multi-line quoted cells.
 * - Preserves leading apostrophes literally instead of blindly stripping them
 *   (to avoid corrupting Vietnamese/English quotes); numeric math values in the
 *   template are wrapped in LaTeX `$...$` so Excel formula prefixes are avoided.
 * - Stops early once `maxRecords` non-empty records have been collected so
 *   oversized files cannot stall the browser tab.
 */
export function parseCsvRecords(
  input: string,
  options?: { maxRecords?: number },
): {
  records: CsvRecord[];
  syntaxErrors: string[];
  truncated: boolean;
} {
  const text = input.startsWith('\uFEFF') ? input.slice(1) : input;
  const maxRecords = options?.maxRecords;
  const records: CsvRecord[] = [];
  const syntaxErrors: string[] = [];

  let fields: string[] = [];
  let field = '';
  let inQuotes = false;
  let quoteClosed = false;
  let currentLine = 1;
  let recordStartLine = 1;
  let hasContent = false;
  let invalidQuoteReported = false;
  let truncated = false;

  const pushRecord = () => {
    fields.push(field);
    if (fields.some((cell) => cell.trim().length > 0)) {
      records.push({ rowNumber: recordStartLine, fields });
      if (maxRecords !== undefined && records.length >= maxRecords) {
        truncated = true;
      }
    }
    fields = [];
    field = '';
    quoteClosed = false;
    hasContent = false;
    invalidQuoteReported = false;
    recordStartLine = currentLine;
  };

  for (let i = 0; i < text.length; i += 1) {
    if (truncated) break;
    const ch = text[i]!;

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
          quoteClosed = true;
        }
      } else {
        if (ch === '\r') {
          if (text[i + 1] === '\n') {
            i += 1;
          }
          field += '\n';
          currentLine += 1;
        } else if (ch === '\n') {
          field += '\n';
          currentLine += 1;
        } else {
          field += ch;
        }
      }
      continue;
    }

    if (ch === ',') {
      hasContent = true;
      fields.push(field);
      field = '';
      quoteClosed = false;
      invalidQuoteReported = false;
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') {
        i += 1;
      }
      currentLine += 1;
      if (hasContent || field.length > 0 || fields.length > 0) {
        pushRecord();
      } else {
        recordStartLine = currentLine;
      }
    } else if (ch === '"') {
      if (field.length === 0 && !quoteClosed) {
        inQuotes = true;
        hasContent = true;
      } else {
        if (!invalidQuoteReported) {
          syntaxErrors.push(
            quoteClosed
              ? `Dòng ${recordStartLine}: Có dấu ngoặc kép thừa sau khi ô đã đóng.`
              : `Dòng ${recordStartLine}: Dấu ngoặc kép không hợp lệ bên trong ô không bọc ngoặc kép.`,
          );
          invalidQuoteReported = true;
        }
        hasContent = true;
        field += ch;
      }
    } else if (quoteClosed) {
      // Ignore trailing spaces/tabs after a closing quote per practical CSV
      // compatibility without polluting the parsed field value.
      if (ch !== ' ' && ch !== '\t') {
        if (!invalidQuoteReported) {
          syntaxErrors.push(
            `Dòng ${recordStartLine}: Có ký tự nằm ngoài dấu ngoặc kép sau khi ô đã đóng.`,
          );
          invalidQuoteReported = true;
        }
        field += ch;
      }
    } else {
      hasContent = true;
      field += ch;
    }
  }

  if (!truncated) {
    if (inQuotes) {
      syntaxErrors.push(
        `Dòng ${recordStartLine}: Dấu ngoặc kép chưa được đóng. Hãy kiểm tra lại tệp CSV.`,
      );
    }

    if (hasContent || field.length > 0 || fields.length > 0) {
      pushRecord();
    }
  }

  return { records, syntaxErrors, truncated };
}

/**
 * Parses a CSV file in the browser, validates required headers and row limits,
 * surfaces unrecognized headers so typos are never dropped silently, and checks
 * every data row against the shared Zod question import contract.
 */
export function parseQuestionImportCsv(
  text: string,
  options?: { maxRows?: number },
): QuestionImportParseResult {
  const rawMaxRows = options?.maxRows;
  const maxRows =
    typeof rawMaxRows === 'number' &&
    Number.isInteger(rawMaxRows) &&
    rawMaxRows > 0
      ? rawMaxRows
      : DEFAULT_MAX_IMPORT_ROWS;

  // Read at most header + maxRows + 1 records to fail fast on oversized files.
  const { records, syntaxErrors, truncated } = parseCsvRecords(text, {
    maxRecords: maxRows + 2,
  });
  const headerErrors: string[] = [];
  const unknownHeaders: string[] = [];

  if (syntaxErrors.length > 0) {
    return {
      headerErrors,
      syntaxErrors,
      unknownHeaders,
      rows: [],
      validCount: 0,
      invalidCount: 0,
    };
  }

  if (records.length === 0) {
    return {
      headerErrors: ['Tệp CSV đang trống hoặc chỉ có dòng trắng.'],
      syntaxErrors,
      unknownHeaders,
      rows: [],
      validCount: 0,
      invalidCount: 0,
    };
  }

  const headerRecord = records[0]!;
  const columnKeyByIndex = new Map<number, QuestionImportColumnKey>();
  const seenKeys = new Set<QuestionImportColumnKey>();

  headerRecord.fields.forEach((rawHeader, index) => {
    const trimmed = rawHeader.replace(/^\uFEFF/, '').trim();
    if (!trimmed) return;
    const key = normalizeImportHeader(trimmed);
    if (!key) {
      unknownHeaders.push(trimmed);
      return;
    }
    if (seenKeys.has(key)) {
      headerErrors.push(
        `Tiêu đề cột "${trimmed}" bị trùng lặp (cùng ánh xạ tới cột ${key}).`,
      );
      return;
    }
    seenKeys.add(key);
    columnKeyByIndex.set(index, key);
  });

  const missingColumns = REQUIRED_COLUMNS.filter(
    (col) => !seenKeys.has(col.key),
  );
  if (missingColumns.length > 0) {
    headerErrors.push(
      `Thiếu cột bắt buộc: ${missingColumns.map((col) => `${col.label} (${col.key})`).join(', ')}.`,
    );
  }

  if (headerErrors.length > 0) {
    return {
      headerErrors,
      syntaxErrors,
      unknownHeaders,
      rows: [],
      validCount: 0,
      invalidCount: 0,
    };
  }

  const dataRecords = records.slice(1);
  if (dataRecords.length === 0) {
    return {
      headerErrors: ['Tệp CSV chưa có dòng dữ liệu câu hỏi nào.'],
      syntaxErrors,
      unknownHeaders,
      rows: [],
      validCount: 0,
      invalidCount: 0,
    };
  }

  if (truncated || dataRecords.length > maxRows) {
    return {
      headerErrors: [
        truncated
          ? `Tệp CSV có nhiều hơn ${maxRows} dòng dữ liệu, vượt quá giới hạn mỗi lần nhập.`
          : `Tệp CSV có ${dataRecords.length} dòng dữ liệu, vượt quá giới hạn ${maxRows} dòng mỗi lần nhập.`,
      ],
      syntaxErrors,
      unknownHeaders,
      rows: [],
      validCount: 0,
      invalidCount: 0,
    };
  }

  const rawRows = dataRecords.map((record) => {
    const cells: Partial<Record<QuestionImportColumnKey, string>> = {};
    columnKeyByIndex.forEach((key, colIndex) => {
      cells[key] = record.fields[colIndex] ?? '';
    });
    return {
      rowNumber: record.rowNumber,
      cells,
      extraNonEmptyCount: record.fields
        .slice(headerRecord.fields.length)
        .filter((cell) => cell.trim().length > 0).length,
    };
  });

  const validated = validateQuestionImportRows(rawRows);
  const rows = validated.map((row, idx) => {
    const extraCount = rawRows[idx]?.extraNonEmptyCount ?? 0;
    if (extraCount === 0) return row;
    return {
      ...row,
      status: 'invalid' as const,
      draft: null,
      issues: [
        ...row.issues,
        {
          field: 'row' as const,
          message: `Có ${extraCount} ô dữ liệu nằm ngoài tiêu đề cột.`,
        },
      ],
    };
  });

  const validCount = rows.filter((row) => row.status === 'valid').length;
  const invalidCount = rows.length - validCount;

  return {
    headerErrors,
    syntaxErrors,
    unknownHeaders,
    rows,
    validCount,
    invalidCount,
  };
}
