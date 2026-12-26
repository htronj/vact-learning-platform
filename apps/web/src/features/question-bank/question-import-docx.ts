import {
  normalizeImportText,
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

export const QUESTION_IMPORT_DOCX_TEMPLATE_FILENAME =
  'vact-mau-nhap-cau-hoi.docx';

const MAX_PG_INT4 = 2_147_483_647;
const REQUIRED_COLUMNS = QUESTION_IMPORT_COLUMNS.filter((col) => col.required);

const FIFTH_DOCX_SAMPLE_ROW: Record<QuestionImportColumnKey, string> = {
  ma_cau: 'MATH-002',
  phan: 'math',
  chuyen_de: 'Xác suất & Thống kê',
  do_kho: 'easy',
  noi_dung:
    'Tung một đồng xu cân đối một lần. Xác suất xuất hiện mặt ngửa là bao nhiêu?',
  phuong_an_a: '$1/4$',
  phuong_an_b: '$1/2$',
  phuong_an_c: '$3/4$',
  phuong_an_d: '$1$',
  dap_an: 'B',
  loi_giai:
    'Đồng xu cân đối có 2 khả năng đồng khả năng (sấp, ngửa), nên xác suất mặt ngửa là $1/2$.',
  nhom: '',
};

/** 5 synthetic sample questions covering vi, en, math, and sci (T028.7). */
export const QUESTION_IMPORT_DOCX_SAMPLE_ROWS: readonly Record<
  QuestionImportColumnKey,
  string
>[] = [...QUESTION_IMPORT_SAMPLE_ROWS, FIFTH_DOCX_SAMPLE_ROW];

const FIELD_LABEL_ALIASES: Record<string, QuestionImportColumnKey> = {
  'ma cau': 'ma_cau',
  'ma cau hoi': 'ma_cau',
  ma: 'ma_cau',
  phan: 'phan',
  'phan thi': 'phan',
  mon: 'phan',
  'mon hoc': 'phan',
  'chuyen de': 'chuyen_de',
  'do kho': 'do_kho',
  nhom: 'nhom',
  'ma nhom': 'nhom',
  'nhom du kien': 'nhom',
  'noi dung': 'noi_dung',
  'noi dung cau hoi': 'noi_dung',
  'de bai': 'noi_dung',
  'dap an': 'dap_an',
  'dap an dung': 'dap_an',
  'loi giai': 'loi_giai',
  'giai thich': 'loi_giai',
  'huong dan': 'loi_giai',
};

const OPTION_FIELD_BY_LETTER: Record<string, QuestionImportColumnKey> = {
  a: 'phuong_an_a',
  b: 'phuong_an_b',
  c: 'phuong_an_c',
  d: 'phuong_an_d',
};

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

function resolveRelativePartPath(
  baseDir: string,
  target: string,
): string | null {
  const raw = target.replace(/\\/g, '/').trim();
  if (!raw) return null;
  const combined = raw.startsWith('/')
    ? raw.slice(1)
    : baseDir
      ? `${baseDir}/${raw}`
      : raw;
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

function resolveMainDocumentPath(entries: Map<string, Uint8Array>): {
  documentPath: string | null;
  error: string | null;
} {
  const rootRelsBytes = entries.get('_rels/.rels');
  if (!rootRelsBytes) {
    return {
      documentPath: entries.has('word/document.xml')
        ? 'word/document.xml'
        : null,
      error: null,
    };
  }

  const relsXml = utf8Decode(rootRelsBytes);
  const relPattern = /<(?:[a-zA-Z0-9_]+:)?Relationship\s+[^>]*\/?>/g;
  let match: RegExpExecArray | null;
  let declaredOfficeTarget: string | null = null;

  while ((match = relPattern.exec(relsXml)) !== null) {
    const type = extractXmlAttribute(match[0], 'Type') ?? '';
    const targetMode = extractXmlAttribute(match[0], 'TargetMode') ?? '';
    if (
      type.endsWith('/officeDocument') &&
      targetMode.toLowerCase() !== 'external'
    ) {
      declaredOfficeTarget = extractXmlAttribute(match[0], 'Target');
      break;
    }
  }

  if (!declaredOfficeTarget) {
    return {
      documentPath: null,
      error: 'Không tìm thấy khai báo tài liệu chính trong _rels/.rels.',
    };
  }

  const resolved = resolveRelativePartPath('', declaredOfficeTarget);
  if (!resolved || !entries.has(resolved)) {
    return {
      documentPath: null,
      error: `Không tìm thấy tệp nội dung Word được khai báo ("${declaredOfficeTarget}").`,
    };
  }

  return { documentPath: resolved, error: null };
}

const IGNORED_WORD_TAGS = new Set(['del', 'instrText', 'rubyPr', 'rt']);

/**
 * Removes ignored Word elements (tracked deletions, field instructions, ruby
 * annotations) using a depth-aware tag scanner so self-closing tags with
 * attributes and nested deletions never swallow or leak sibling text.
 */
function stripIgnoredWordMarkup(xml: string): string {
  const tagPattern =
    /<(\/?)(?:[a-zA-Z0-9_]+:)?([a-zA-Z0-9_]+)(?:\s[^>]*?)?(\/?)>/g;
  const output: string[] = [];
  const skipStack: string[] = [];
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = tagPattern.exec(xml)) !== null) {
    const isClosing = match[1] === '/';
    const localName = match[2]!;
    const isSelfClosing = !isClosing && match[3] === '/';
    const tagStart = match.index;
    const tagEnd = tagPattern.lastIndex;

    if (skipStack.length === 0) {
      output.push(xml.slice(cursor, tagStart));
      if (!isClosing && !isSelfClosing && IGNORED_WORD_TAGS.has(localName)) {
        skipStack.push(localName);
      } else if (!isSelfClosing || !IGNORED_WORD_TAGS.has(localName)) {
        output.push(match[0]);
      }
    } else if (isSelfClosing) {
      // Ignore self-closing tags nested inside an ignored element.
    } else if (!isClosing && IGNORED_WORD_TAGS.has(localName)) {
      if (localName === skipStack[skipStack.length - 1]) {
        skipStack.push(localName);
      }
    } else if (isClosing && localName === skipStack[skipStack.length - 1]) {
      skipStack.pop();
    }

    cursor = tagEnd;
  }

  if (skipStack.length === 0) {
    output.push(xml.slice(cursor));
  }

  return output.join('');
}

/**
 * Extracts inner XML bodies for top-level occurrences of `<prefix:localName>`,
 * handling self-closing tags and arbitrary nesting depth without truncation.
 */
function extractTopLevelElementBodies(
  xml: string,
  localName: string,
): Array<string | null> {
  const escaped = escapeRegExp(localName);
  const tagPattern = new RegExp(
    `<(\\/?)(?:[a-zA-Z0-9_]+:)?${escaped}(?=\\s|\\/|>)[^>]*?(\\/?)>`,
    'g',
  );
  const bodies: Array<string | null> = [];
  let depth = 0;
  let contentStart = 0;
  let match: RegExpExecArray | null;

  while ((match = tagPattern.exec(xml)) !== null) {
    const isClosing = match[1] === '/';
    const isSelfClosing = !isClosing && match[2] === '/';

    if (isSelfClosing) {
      if (depth === 0) {
        bodies.push(null);
      }
      continue;
    }

    if (!isClosing) {
      if (depth === 0) {
        contentStart = tagPattern.lastIndex;
      }
      depth += 1;
    } else if (depth > 0) {
      depth -= 1;
      if (depth === 0) {
        bodies.push(xml.slice(contentStart, match.index));
      }
    }
  }

  return bodies;
}

function extractParagraphText(paragraphBody: string): string {
  const cleaned = stripIgnoredWordMarkup(paragraphBody);
  const parts: string[] = [];
  const tokenPattern =
    /<(?:[a-zA-Z0-9_]+:)?(t)(?:\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/(?:[a-zA-Z0-9_]+:)?t>)|<(?:[a-zA-Z0-9_]+:)?(tab|br|cr)(?:\s[^>]*?)?(?:\/>|><\/(?:[a-zA-Z0-9_]+:)?(?:tab|br|cr)>)/g;
  let match: RegExpExecArray | null;

  while ((match = tokenPattern.exec(cleaned)) !== null) {
    if (match[1] === 't') {
      if (match[2] !== undefined) {
        parts.push(decodeXmlEntities(match[2]));
      }
    } else if (match[3] === 'tab') {
      parts.push(' ');
    } else if (match[3] === 'br' || match[3] === 'cr') {
      parts.push('\n');
    }
  }

  return parts.join('');
}

function extractParagraphs(xml: string): string[] {
  return extractTopLevelElementBodies(xml, 'p').map((body) =>
    body === null ? '' : extractParagraphText(body),
  );
}

function extractTableRows(tableBody: string): string[][] {
  const rows: string[][] = [];

  for (const trBody of extractTopLevelElementBodies(tableBody, 'tr')) {
    if (trBody === null) continue;

    const cells: string[] = [];
    for (const tcBody of extractTopLevelElementBodies(trBody, 'tc')) {
      if (tcBody === null) {
        cells.push('');
        continue;
      }
      cells.push(extractParagraphs(tcBody).join('\n').trim());
    }

    if (cells.some((cell) => cell.length > 0)) {
      rows.push(cells);
    }
  }

  return rows;
}

function countMatchedHeaders(headerRow: readonly string[]): {
  recognizedCount: number;
  hasAllRequired: boolean;
} {
  const seenKeys = new Set<QuestionImportColumnKey>();
  let recognizedCount = 0;

  for (const rawHeader of headerRow) {
    const key = normalizeImportHeader(rawHeader.trim());
    if (key) {
      recognizedCount += 1;
      seenKeys.add(key);
    }
  }

  return {
    recognizedCount,
    hasAllRequired: REQUIRED_COLUMNS.every((col) => seenKeys.has(col.key)),
  };
}

function parseImportTable(
  tableRows: readonly (readonly string[])[],
  maxRows: number,
): QuestionImportParseResult {
  const headerRow = tableRows[0]!;
  const headerErrors: string[] = [];
  const unknownHeaders: string[] = [];
  const columnKeyByIndex = new Map<number, QuestionImportColumnKey>();
  const seenKeys = new Set<QuestionImportColumnKey>();

  headerRow.forEach((rawHeader, index) => {
    const trimmed = rawHeader.trim();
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
      `Thiếu cột bắt buộc trong bảng Word: ${missingColumns.map((col) => `${col.label} (${col.key})`).join(', ')}.`,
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

  const dataRows = tableRows.slice(1);
  if (dataRows.length === 0) {
    return {
      headerErrors: ['Bảng câu hỏi trong tệp .docx chưa có dòng dữ liệu nào.'],
      syntaxErrors: [],
      unknownHeaders,
      rows: [],
      validCount: 0,
      invalidCount: 0,
    };
  }

  if (dataRows.length > maxRows) {
    return {
      headerErrors: [
        `Bảng trong tệp .docx có ${dataRows.length} dòng dữ liệu, vượt quá giới hạn ${maxRows} dòng mỗi lần nhập.`,
      ],
      syntaxErrors: [],
      unknownHeaders,
      rows: [],
      validCount: 0,
      invalidCount: 0,
    };
  }

  const rawRows = dataRows.map((record, idx) => {
    const cells: Partial<Record<QuestionImportColumnKey, string>> = {};
    columnKeyByIndex.forEach((key, colIndex) => {
      cells[key] = record[colIndex] ?? '';
    });
    const extraNonEmptyCount = record
      .slice(headerRow.length)
      .filter((cell) => cell.trim().length > 0).length;
    return {
      rowNumber: idx + 2,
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
  return {
    headerErrors,
    syntaxErrors: [],
    unknownHeaders,
    rows,
    validCount,
    invalidCount: rows.length - validCount,
  };
}

function collectCandidateTables(documentXml: string): {
  fullTable: string[][] | null;
  partialTable: string[][] | null;
} {
  let fullTable: string[][] | null = null;
  let partialTable: string[][] | null = null;

  for (const tblBody of extractTopLevelElementBodies(documentXml, 'tbl')) {
    if (!tblBody) continue;
    const rows = extractTableRows(tblBody);
    if (rows.length === 0) continue;
    const { recognizedCount, hasAllRequired } = countMatchedHeaders(rows[0]!);
    if (hasAllRequired) {
      fullTable = rows;
      break;
    }
    if (!partialTable && recognizedCount >= 2) {
      partialTable = rows;
    }
  }

  return { fullTable, partialTable };
}

const QUESTION_START_PATTERN =
  /^(?:Câu|CÂU|Question|QUESTION)\s*(?:(?:số|SỐ)\s*)?(\d+)\s*(?:[:.)]\s*(.*)|$)/u;
const OPTION_LINE_PATTERN = /^([A-Da-d])\s*[.):]\s*(.*)$/;

function matchLabelledField(
  line: string,
): { key: QuestionImportColumnKey; value: string } | null {
  const colonIdx = line.indexOf(':');
  if (colonIdx <= 0) return null;
  const rawLabel = line.slice(0, colonIdx);
  const normalizedLabel = normalizeImportText(rawLabel);
  if (
    !Object.prototype.hasOwnProperty.call(FIELD_LABEL_ALIASES, normalizedLabel)
  ) {
    return null;
  }
  return {
    key: FIELD_LABEL_ALIASES[normalizedLabel]!,
    value: line.slice(colonIdx + 1).trim(),
  };
}

function allocateRowNumber(
  parsedNum: number,
  currentCount: number,
  usedNumbers: Set<number>,
): number {
  if (
    Number.isInteger(parsedNum) &&
    parsedNum >= 1 &&
    parsedNum <= MAX_PG_INT4 &&
    !usedNumbers.has(parsedNum)
  ) {
    usedNumbers.add(parsedNum);
    return parsedNum;
  }
  let fallback = currentCount + 1;
  while (usedNumbers.has(fallback)) {
    fallback = fallback >= MAX_PG_INT4 ? 1 : fallback + 1;
  }
  usedNumbers.add(fallback);
  return fallback;
}

function parseLabelledParagraphs(
  documentXml: string,
  maxRows: number,
): QuestionImportParseResult & { foundBlocks: boolean } {
  const lines = extractParagraphs(documentXml).flatMap((p) => p.split(/\r?\n/));

  type Block = {
    rowNumber: number;
    hasExplicitContent: boolean;
    cells: Partial<Record<QuestionImportColumnKey, string>>;
  };

  const blocks: Block[] = [];
  const usedNumbers = new Set<number>();
  let current: Block | null = null;
  let activeField: QuestionImportColumnKey | null = null;
  let truncated = false;

  const appendValue = (
    block: Block,
    key: QuestionImportColumnKey,
    value: string,
  ) => {
    const existing = block.cells[key];
    if (!existing) {
      block.cells[key] = value;
    } else if (value.length > 0) {
      block.cells[key] = `${existing}\n${value}`;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.normalize('NFC').trim();
    if (!line) continue;

    const startMatch = QUESTION_START_PATTERN.exec(line);
    if (startMatch) {
      if (current) {
        blocks.push(current);
        if (blocks.length >= maxRows) {
          truncated = true;
          current = null;
          break;
        }
      }
      const parsedNum = Number.parseInt(startMatch[1]!, 10);
      const rowNumber = allocateRowNumber(
        parsedNum,
        blocks.length,
        usedNumbers,
      );
      const trailing = (startMatch[2] ?? '').trim();

      current = {
        rowNumber,
        hasExplicitContent: false,
        cells: trailing ? { noi_dung: trailing } : {},
      };
      activeField = trailing ? 'noi_dung' : null;
      continue;
    }

    if (!current) continue;

    const labelMatch = matchLabelledField(line);
    if (labelMatch) {
      activeField = labelMatch.key;
      if (labelMatch.key === 'noi_dung' && !current.hasExplicitContent) {
        // Explicit "Nội dung:" replaces any inline annotation on "Câu N: (...)".
        current.hasExplicitContent = true;
        current.cells.noi_dung = labelMatch.value;
      } else if (labelMatch.value.length > 0) {
        appendValue(current, labelMatch.key, labelMatch.value);
      }
      continue;
    }

    // Do not let sub-points like "a) ..." inside an explanation or after
    // "Đáp án:" mutate options A–D.
    if (activeField !== 'loi_giai' && !current.cells.dap_an) {
      const optionMatch = OPTION_LINE_PATTERN.exec(line);
      if (optionMatch) {
        const optionKey =
          OPTION_FIELD_BY_LETTER[optionMatch[1]!.toLowerCase()]!;
        activeField = optionKey;
        const optionText = optionMatch[2]!.trim();
        if (optionText.length > 0) {
          appendValue(current, optionKey, optionText);
        }
        continue;
      }
    }

    if (activeField) {
      appendValue(current, activeField, line);
    }
  }

  if (current && !truncated) {
    blocks.push(current);
  }

  if (truncated || blocks.length > maxRows) {
    return {
      headerErrors: [
        `Tệp .docx có nhiều hơn ${maxRows} câu hỏi, vượt quá giới hạn mỗi lần nhập.`,
      ],
      syntaxErrors: [],
      unknownHeaders: [],
      rows: [],
      validCount: 0,
      invalidCount: 0,
      foundBlocks: true,
    };
  }

  if (blocks.length === 0) {
    return {
      headerErrors: [
        'Không tìm thấy câu hỏi hợp lệ trong tệp .docx. Hãy dùng mẫu nhãn "Câu 1:", "Phần:", "Chuyên đề:", "Nội dung:", "A."–"D.", "Đáp án:" hoặc bảng 12 cột chuẩn.',
      ],
      syntaxErrors: [],
      unknownHeaders: [],
      rows: [],
      validCount: 0,
      invalidCount: 0,
      foundBlocks: false,
    };
  }

  const rows = validateQuestionImportRows(blocks);
  const validCount = rows.filter((row) => row.status === 'valid').length;

  return {
    headerErrors: [],
    syntaxErrors: [],
    unknownHeaders: [],
    rows,
    validCount,
    invalidCount: rows.length - validCount,
    foundBlocks: true,
  };
}

function paragraphXml(text: string, bold = false): string {
  const runProps = bold ? '<w:rPr><w:b/></w:rPr>' : '';
  return `<w:p><w:r>${runProps}<w:t xml:space="preserve">${escapeXmlText(text)}</w:t></w:r></w:p>`;
}

/**
 * Generates a valid minimal OOXML `.docx` template containing 5 synthetic
 * sample questions covering all 4 V-ACT subjects (T028.7).
 */
export function buildQuestionImportTemplateDocx(): Uint8Array {
  const paragraphs: string[] = [
    paragraphXml('MẪU NHẬP CÂU HỎI V-ACT (WORD .DOCX)', true),
    paragraphXml(
      'Giữ nguyên các nhãn đầu dòng ("Câu N:", "Phần:", "Chuyên đề:", "Nội dung:", "A."–"D.", "Đáp án:") để hệ thống tách câu chính xác.',
    ),
    '<w:p/>',
  ];

  QUESTION_IMPORT_DOCX_SAMPLE_ROWS.forEach((row, index) => {
    paragraphs.push(paragraphXml(`Câu ${index + 1}:`, true));
    if (row.ma_cau) paragraphs.push(paragraphXml(`Mã câu: ${row.ma_cau}`));
    paragraphs.push(paragraphXml(`Phần: ${row.phan}`));
    paragraphs.push(paragraphXml(`Chuyên đề: ${row.chuyen_de}`));
    if (row.do_kho) paragraphs.push(paragraphXml(`Độ khó: ${row.do_kho}`));
    if (row.nhom) paragraphs.push(paragraphXml(`Nhóm: ${row.nhom}`));
    paragraphs.push(paragraphXml(`Nội dung: ${row.noi_dung}`));
    paragraphs.push(paragraphXml(`A. ${row.phuong_an_a}`));
    paragraphs.push(paragraphXml(`B. ${row.phuong_an_b}`));
    if (row.phuong_an_c) paragraphs.push(paragraphXml(`C. ${row.phuong_an_c}`));
    if (row.phuong_an_d) paragraphs.push(paragraphXml(`D. ${row.phuong_an_d}`));
    paragraphs.push(paragraphXml(`Đáp án: ${row.dap_an}`));
    if (row.loi_giai)
      paragraphs.push(paragraphXml(`Lời giải: ${row.loi_giai}`));
    paragraphs.push('<w:p/>');
  });

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${paragraphs.join('')}
    <w:sectPr/>
  </w:body>
</w:document>`;

  return buildZipArchive([
    { name: '[Content_Types].xml', data: utf8Encode(contentTypesXml) },
    { name: '_rels/.rels', data: utf8Encode(rootRelsXml) },
    { name: 'word/document.xml', data: utf8Encode(documentXml) },
  ]);
}

/**
 * Parses a Word `.docx` document in the browser, supporting both the
 * 12-column table format and labelled paragraph format, returning the same
 * `QuestionImportParseResult` shape used for CSV and `.xlsx` (T028.7).
 */
export async function parseQuestionImportDocx(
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
          : 'Không thể đọc tệp Word (.docx).',
      ],
      unknownHeaders: [],
      rows: [],
      validCount: 0,
      invalidCount: 0,
    };
  }

  const { documentPath, error: relsError } = resolveMainDocumentPath(entries);
  if (relsError || !documentPath) {
    return {
      headerErrors: [
        relsError ??
          'Không tìm thấy nội dung chính (word/document.xml) trong tệp .docx.',
      ],
      syntaxErrors: [],
      unknownHeaders: [],
      rows: [],
      validCount: 0,
      invalidCount: 0,
    };
  }

  const documentBytes = entries.get(documentPath);
  if (!documentBytes) {
    return {
      headerErrors: [
        'Không tìm thấy nội dung chính (word/document.xml) trong tệp .docx.',
      ],
      syntaxErrors: [],
      unknownHeaders: [],
      rows: [],
      validCount: 0,
      invalidCount: 0,
    };
  }

  const documentXml = utf8Decode(documentBytes);
  const { fullTable, partialTable } = collectCandidateTables(documentXml);
  if (fullTable) {
    return parseImportTable(fullTable, maxRows);
  }

  const { foundBlocks, ...labelledResult } = parseLabelledParagraphs(
    documentXml,
    maxRows,
  );
  if (foundBlocks) {
    return labelledResult;
  }

  if (partialTable) {
    return parseImportTable(partialTable, maxRows);
  }

  return labelledResult;
}
