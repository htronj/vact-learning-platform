import {
  QUESTION_IMPORT_COLUMNS,
  QUESTION_IMPORT_SAMPLE_ROWS,
  validateQuestionImportRows,
  type QuestionImportColumnKey,
} from '@vact/contracts';
import {
  buildZipArchive,
  decodeXmlEntities,
  escapeXmlText,
  readZipEntries,
  utf8Decode,
  utf8Encode,
} from './ooxml-zip';
import {
  DEFAULT_MAX_IMPORT_ROWS,
  normalizeImportHeader,
  type QuestionImportParseResult,
} from './question-import-csv';

export const QUESTION_IMPORT_XLSX_TEMPLATE_FILENAME =
  'vact-mau-nhap-cau-hoi.xlsx';

const REQUIRED_COLUMNS = QUESTION_IMPORT_COLUMNS.filter((col) => col.required);

function columnIndexToLetters(index: number): string {
  let num = index + 1;
  let letters = '';
  while (num > 0) {
    const rem = (num - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    num = Math.floor((num - 1) / 26);
  }
  return letters;
}

function columnLettersToIndex(ref: string): number | null {
  const match = /^([A-Za-z]+)/.exec(ref.trim());
  if (!match) return null;
  const letters = match[1]!.toUpperCase();
  let index = 0;
  for (let i = 0; i < letters.length; i += 1) {
    index = index * 26 + (letters.charCodeAt(i) - 64);
  }
  return index - 1;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractXmlAttribute(tag: string, name: string): string | null {
  const escaped = escapeRegExp(name);
  const pattern = new RegExp(
    `(?:^|\\s)${escaped}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`,
  );
  const match = pattern.exec(tag);
  if (!match) return null;
  return decodeXmlEntities(match[1] ?? match[2] ?? '');
}

function extractRelationshipIdAttribute(tag: string): string | null {
  const match =
    /(?:^|\s)(?:[a-zA-Z0-9_]+:)?id\s*=\s*(?:"([^"]*)"|'([^']*)')/.exec(tag);
  if (!match) return null;
  return decodeXmlEntities(match[1] ?? match[2] ?? '');
}

function stripPhoneticGuides(xml: string): string {
  return xml
    .replace(
      /<(?:[a-zA-Z0-9_]+:)?rPh(?:\s[^>]*)?(?:\/>|>[\s\S]*?<\/(?:[a-zA-Z0-9_]+:)?rPh>)/g,
      '',
    )
    .replace(
      /<(?:[a-zA-Z0-9_]+:)?phoneticPr(?:\s[^>]*)?(?:\/>|>[\s\S]*?<\/(?:[a-zA-Z0-9_]+:)?phoneticPr>)/g,
      '',
    );
}

function extractTextNodes(xml: string): string {
  const cleaned = stripPhoneticGuides(xml);
  const parts: string[] = [];
  const pattern =
    /<(?:[a-zA-Z0-9_]+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:[a-zA-Z0-9_]+:)?t>/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(cleaned)) !== null) {
    parts.push(decodeXmlEntities(match[1]!));
  }
  return parts.join('');
}

function parseSharedStrings(xml: string): string[] {
  const items: string[] = [];
  const siPattern =
    /<(?:[a-zA-Z0-9_]+:)?si(?:\s[^>]*)?(?:\/>|>([\s\S]*?)<\/(?:[a-zA-Z0-9_]+:)?si>)/g;
  let match: RegExpExecArray | null;
  while ((match = siPattern.exec(xml)) !== null) {
    const body = match[1];
    items.push(body === undefined ? '' : extractTextNodes(body));
  }
  return items;
}

function resolveOoxmlRelativePath(
  baseDir: string,
  target: string,
): string | null {
  const raw = target.replace(/\\/g, '/').trim();
  if (!raw) return null;
  const combined = raw.startsWith('/') ? raw.slice(1) : `${baseDir}/${raw}`;
  const parts = combined.split('/');
  const resolved: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (resolved.length === 0) return null;
      resolved.pop();
    } else {
      resolved.push(part);
    }
  }
  return resolved.length > 0 ? resolved.join('/') : null;
}

type WorkbookPaths = {
  sheetPath: string | null;
  sharedStringsPath: string | null;
  error: string | null;
};

function resolveWorkbookPaths(entries: Map<string, Uint8Array>): WorkbookPaths {
  const workbookBytes = entries.get('xl/workbook.xml');
  const relsBytes = entries.get('xl/_rels/workbook.xml.rels');

  let sharedStringsPath: string | null = entries.has('xl/sharedStrings.xml')
    ? 'xl/sharedStrings.xml'
    : null;

  if (!workbookBytes || !relsBytes) {
    return {
      sheetPath: entries.has('xl/worksheets/sheet1.xml')
        ? 'xl/worksheets/sheet1.xml'
        : null,
      sharedStringsPath,
      error: null,
    };
  }

  const workbookXml = utf8Decode(workbookBytes);
  const relsXml = utf8Decode(relsBytes);

  const relTargets = new Map<string, { target: string; type: string }>();
  const relPattern = /<(?:[a-zA-Z0-9_]+:)?Relationship\s+[^>]*\/?>/g;
  let relMatch: RegExpExecArray | null;
  while ((relMatch = relPattern.exec(relsXml)) !== null) {
    const id = extractXmlAttribute(relMatch[0], 'Id');
    const target = extractXmlAttribute(relMatch[0], 'Target');
    const type = extractXmlAttribute(relMatch[0], 'Type') ?? '';
    if (id && target) {
      relTargets.set(id, { target, type });
      if (type.endsWith('/sharedStrings')) {
        const resolvedShared = resolveOoxmlRelativePath('xl', target);
        if (resolvedShared && entries.has(resolvedShared)) {
          sharedStringsPath = resolvedShared;
        }
      }
    }
  }

  const sheetTags: string[] = [];
  const sheetPattern = /<(?:[a-zA-Z0-9_]+:)?sheet(?:\s[^>]*?)?\/?>/g;
  let sheetMatch: RegExpExecArray | null;
  while ((sheetMatch = sheetPattern.exec(workbookXml)) !== null) {
    sheetTags.push(sheetMatch[0]);
  }

  if (sheetTags.length === 0) {
    return {
      sheetPath: null,
      sharedStringsPath,
      error: 'Không tìm thấy khai báo trang tính nào trong workbook.xml.',
    };
  }

  const chosenSheetTag =
    sheetTags.find((tag) => {
      const state = extractXmlAttribute(tag, 'state');
      return state !== 'hidden' && state !== 'veryHidden';
    }) ?? sheetTags[0]!;

  const relId = extractRelationshipIdAttribute(chosenSheetTag);
  const rel = relId ? relTargets.get(relId) : undefined;
  const resolvedSheet = rel ? resolveOoxmlRelativePath('xl', rel.target) : null;

  if (!resolvedSheet || !entries.has(resolvedSheet)) {
    return {
      sheetPath: null,
      sharedStringsPath,
      error: 'Không tìm thấy tệp trang tính được khai báo trong workbook.xml.',
    };
  }

  return { sheetPath: resolvedSheet, sharedStringsPath, error: null };
}

function parseWorksheetRows(
  xml: string,
  sharedStrings: readonly string[],
  maxRecords?: number,
): {
  rows: Array<{ rowNumber: number; cellsByIndex: Map<number, string> }>;
  truncated: boolean;
} {
  const rows: Array<{ rowNumber: number; cellsByIndex: Map<number, string> }> =
    [];
  const rowPattern =
    /<(?:[a-zA-Z0-9_]+:)?row(?:\s([^>]*?))?(?:\/>|>([\s\S]*?)<\/(?:[a-zA-Z0-9_]+:)?row>)/g;
  let rowMatch: RegExpExecArray | null;
  let fallbackRowNumber = 0;
  let truncated = false;

  while ((rowMatch = rowPattern.exec(xml)) !== null) {
    fallbackRowNumber += 1;
    const rowAttrs = rowMatch[1] ?? '';
    const rowBody = rowMatch[2];
    if (rowBody === undefined) {
      // Self-closing empty row (<row r="3"/>): do not consume the following row.
      continue;
    }

    const rAttr = extractXmlAttribute(rowAttrs, 'r');
    const parsedRowNumber = rAttr ? Number.parseInt(rAttr, 10) : NaN;
    const rowNumber =
      Number.isInteger(parsedRowNumber) && parsedRowNumber > 0
        ? parsedRowNumber
        : fallbackRowNumber;

    const cellsByIndex = new Map<number, string>();
    const cellPattern =
      /<(?:[a-zA-Z0-9_]+:)?c(?:\s([^>]*?))?(?:\/>|>([\s\S]*?)<\/(?:[a-zA-Z0-9_]+:)?c>)/g;
    let cellMatch: RegExpExecArray | null;
    let nextColIndex = 0;

    while ((cellMatch = cellPattern.exec(rowBody)) !== null) {
      const attrs = cellMatch[1] ?? '';
      const body = cellMatch[2] ?? '';
      const refAttr = extractXmlAttribute(attrs, 'r');
      const colIndex = refAttr ? columnLettersToIndex(refAttr) : nextColIndex;
      const targetIndex = colIndex ?? nextColIndex;
      nextColIndex = targetIndex + 1;

      const cellType = extractXmlAttribute(attrs, 't') ?? 'n';
      let value: string;

      if (cellType === 'inlineStr') {
        value = extractTextNodes(body);
      } else {
        const vMatch =
          /<(?:[a-zA-Z0-9_]+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:[a-zA-Z0-9_]+:)?v>/.exec(
            body,
          );
        const rawValue = vMatch ? decodeXmlEntities(vMatch[1]!) : '';
        if (cellType === 's') {
          const strIdx = Number.parseInt(rawValue, 10);
          value =
            Number.isInteger(strIdx) && strIdx >= 0
              ? (sharedStrings[strIdx] ?? '')
              : '';
        } else if (cellType === 'b') {
          value = rawValue === '' ? '' : rawValue === '1' ? 'TRUE' : 'FALSE';
        } else {
          value = rawValue;
        }
      }

      if (value.length > 0) {
        cellsByIndex.set(targetIndex, value);
      }
    }

    const hasAnyValue = Array.from(cellsByIndex.values()).some(
      (cell) => cell.trim().length > 0,
    );
    if (hasAnyValue) {
      rows.push({ rowNumber, cellsByIndex });
      if (maxRecords !== undefined && rows.length >= maxRecords) {
        truncated = true;
        break;
      }
    }
  }

  return { rows, truncated };
}

/**
 * Generates a standards-compliant OOXML `.xlsx` template workbook with the
 * 12 canonical columns and 4 sample rows matching the CSV template (T028.6).
 */
export function buildQuestionImportTemplateXlsx(): Uint8Array {
  const allRows: string[][] = [
    QUESTION_IMPORT_COLUMNS.map((col) => col.key),
    ...QUESTION_IMPORT_SAMPLE_ROWS.map((row) =>
      QUESTION_IMPORT_COLUMNS.map((col) => row[col.key] ?? ''),
    ),
  ];

  const sheetRowsXml = allRows
    .map((cells, rowIdx) => {
      const rowNum = rowIdx + 1;
      const cellsXml = cells
        .map((value, colIdx) => {
          const ref = `${columnIndexToLetters(colIdx)}${rowNum}`;
          return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escapeXmlText(value)}</t></is></c>`;
        })
        .join('');
      return `<row r="${rowNum}">${cellsXml}</row>`;
    })
    .join('');

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="MauCauHoi" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`;

  const sheet1Xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${sheetRowsXml}</sheetData>
</worksheet>`;

  return buildZipArchive([
    { name: '[Content_Types].xml', data: utf8Encode(contentTypesXml) },
    { name: '_rels/.rels', data: utf8Encode(rootRelsXml) },
    { name: 'xl/workbook.xml', data: utf8Encode(workbookXml) },
    { name: 'xl/_rels/workbook.xml.rels', data: utf8Encode(workbookRelsXml) },
    { name: 'xl/worksheets/sheet1.xml', data: utf8Encode(sheet1Xml) },
  ]);
}

/**
 * Parses an Excel `.xlsx` workbook entirely in the browser and normalizes
 * rows into the exact same `QuestionImportParseResult` format used for CSV.
 */
export async function parseQuestionImportXlsx(
  buffer: ArrayBuffer,
  options?: { maxRows?: number },
): Promise<QuestionImportParseResult> {
  const rawMaxRows = options?.maxRows;
  const maxRows =
    typeof rawMaxRows === 'number' &&
    Number.isInteger(rawMaxRows) &&
    rawMaxRows > 0
      ? rawMaxRows
      : DEFAULT_MAX_IMPORT_ROWS;

  let entries: Map<string, Uint8Array>;
  try {
    entries = await readZipEntries(buffer);
  } catch (error) {
    return {
      headerErrors: [],
      syntaxErrors: [
        error instanceof Error
          ? error.message
          : 'Không thể đọc tệp Excel (.xlsx).',
      ],
      unknownHeaders: [],
      rows: [],
      validCount: 0,
      invalidCount: 0,
    };
  }

  const {
    sheetPath,
    sharedStringsPath,
    error: workbookError,
  } = resolveWorkbookPaths(entries);
  if (workbookError || !sheetPath) {
    return {
      headerErrors: [
        workbookError ?? 'Không tìm thấy trang tính đầu tiên trong tệp .xlsx.',
      ],
      syntaxErrors: [],
      unknownHeaders: [],
      rows: [],
      validCount: 0,
      invalidCount: 0,
    };
  }
  const sheetBytes = entries.get(sheetPath);
  if (!sheetBytes) {
    return {
      headerErrors: ['Không tìm thấy trang tính đầu tiên trong tệp .xlsx.'],
      syntaxErrors: [],
      unknownHeaders: [],
      rows: [],
      validCount: 0,
      invalidCount: 0,
    };
  }

  const sharedStringsBytes = sharedStringsPath
    ? entries.get(sharedStringsPath)
    : undefined;
  const sharedStrings = sharedStringsBytes
    ? parseSharedStrings(utf8Decode(sharedStringsBytes))
    : [];

  const { rows: parsedRows, truncated } = parseWorksheetRows(
    utf8Decode(sheetBytes),
    sharedStrings,
    maxRows + 2,
  );
  if (parsedRows.length === 0) {
    return {
      headerErrors: ['Trang tính đầu tiên trong tệp .xlsx đang trống.'],
      syntaxErrors: [],
      unknownHeaders: [],
      rows: [],
      validCount: 0,
      invalidCount: 0,
    };
  }

  const headerRow = parsedRows[0]!;
  const headerErrors: string[] = [];
  const unknownHeaders: string[] = [];
  const columnKeyByIndex = new Map<number, QuestionImportColumnKey>();
  const seenKeys = new Set<QuestionImportColumnKey>();
  let maxHeaderIndex = -1;

  for (const [colIndex, rawHeader] of headerRow.cellsByIndex.entries()) {
    maxHeaderIndex = Math.max(maxHeaderIndex, colIndex);
    const trimmed = rawHeader.trim();
    if (!trimmed) continue;
    const key = normalizeImportHeader(trimmed);
    if (!key) {
      unknownHeaders.push(trimmed);
      continue;
    }
    if (seenKeys.has(key)) {
      headerErrors.push(
        `Tiêu đề cột "${trimmed}" bị trùng lặp (cùng ánh xạ tới cột ${key}).`,
      );
      continue;
    }
    seenKeys.add(key);
    columnKeyByIndex.set(colIndex, key);
  }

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
      syntaxErrors: [],
      unknownHeaders,
      rows: [],
      validCount: 0,
      invalidCount: 0,
    };
  }

  const dataRows = parsedRows.slice(1);
  if (dataRows.length === 0) {
    return {
      headerErrors: ['Tệp .xlsx chưa có dòng dữ liệu câu hỏi nào.'],
      syntaxErrors: [],
      unknownHeaders,
      rows: [],
      validCount: 0,
      invalidCount: 0,
    };
  }

  if (truncated || dataRows.length > maxRows) {
    return {
      headerErrors: [
        truncated
          ? `Tệp .xlsx có nhiều hơn ${maxRows} dòng dữ liệu, vượt quá giới hạn mỗi lần nhập.`
          : `Tệp .xlsx có ${dataRows.length} dòng dữ liệu, vượt quá giới hạn ${maxRows} dòng mỗi lần nhập.`,
      ],
      syntaxErrors: [],
      unknownHeaders,
      rows: [],
      validCount: 0,
      invalidCount: 0,
    };
  }

  const rawRows = dataRows.map((record) => {
    const cells: Partial<Record<QuestionImportColumnKey, string>> = {};
    columnKeyByIndex.forEach((key, colIndex) => {
      cells[key] = record.cellsByIndex.get(colIndex) ?? '';
    });
    let extraNonEmptyCount = 0;
    record.cellsByIndex.forEach((value, colIndex) => {
      if (colIndex > maxHeaderIndex && value.trim().length > 0) {
        extraNonEmptyCount += 1;
      }
    });
    return {
      rowNumber: record.rowNumber,
      cells,
      extraNonEmptyCount,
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
    syntaxErrors: [],
    unknownHeaders,
    rows,
    validCount,
    invalidCount,
  };
}
