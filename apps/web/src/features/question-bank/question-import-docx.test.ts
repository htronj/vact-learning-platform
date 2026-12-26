import { describe, expect, it } from 'vitest';
import {
  buildZipArchive,
  crc32,
  escapeXmlText,
  readZipEntries,
  utf8Encode,
} from './ooxml-zip';
import {
  buildQuestionImportTemplateDocx,
  parseQuestionImportDocx,
  QUESTION_IMPORT_DOCX_SAMPLE_ROWS,
  QUESTION_IMPORT_DOCX_TEMPLATE_FILENAME,
} from './question-import-docx';

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function deflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new CompressionStream('deflate-raw');
  const writer = stream.writable.getWriter();
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  const writePromise = writer.write(copy).then(() => writer.close());
  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (!value) continue;
    chunks.push(value);
    total += value.byteLength;
  }
  await writePromise;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

async function buildDeflatedDocx(
  entries: ReadonlyArray<{ name: string; data: Uint8Array }>,
): Promise<Uint8Array> {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = utf8Encode(entry.name);
    const compressed = await deflateRaw(entry.data);
    const checksum = crc32(entry.data);

    const localHeader = new Uint8Array(30 + nameBytes.byteLength);
    const localView = new DataView(localHeader.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint16(6, 0x0800, true);
    localView.setUint16(8, 8, true);
    localView.setUint32(14, checksum, true);
    localView.setUint32(18, compressed.byteLength, true);
    localView.setUint32(22, entry.data.byteLength, true);
    localView.setUint16(26, nameBytes.byteLength, true);
    localHeader.set(nameBytes, 30);

    const centralHeader = new Uint8Array(46 + nameBytes.byteLength);
    const centralView = new DataView(centralHeader.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint16(8, 0x0800, true);
    centralView.setUint16(10, 8, true);
    centralView.setUint32(16, checksum, true);
    centralView.setUint32(20, compressed.byteLength, true);
    centralView.setUint32(24, entry.data.byteLength, true);
    centralView.setUint16(28, nameBytes.byteLength, true);
    centralView.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    localParts.push(localHeader, compressed);
    centralParts.push(centralHeader);
    offset += localHeader.byteLength + compressed.byteLength;
  }

  let centralSize = 0;
  for (const part of centralParts) centralSize += part.byteLength;

  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  eocdView.setUint32(0, 0x06054b50, true);
  eocdView.setUint16(8, entries.length, true);
  eocdView.setUint16(10, entries.length, true);
  eocdView.setUint32(12, centralSize, true);
  eocdView.setUint32(16, offset, true);

  const archive = new Uint8Array(offset + centralSize + eocd.byteLength);
  let pos = 0;
  for (const part of localParts) {
    archive.set(part, pos);
    pos += part.byteLength;
  }
  for (const part of centralParts) {
    archive.set(part, pos);
    pos += part.byteLength;
  }
  archive.set(eocd, pos);
  return archive;
}

function wrapDocumentXml(bodyXml: string): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>${bodyXml}</w:body>
</w:document>`;
}

function p(text: string): string {
  return `<w:p><w:r><w:t xml:space="preserve">${escapeXmlText(text)}</w:t></w:r></w:p>`;
}

describe('T028.7 browser DOCX template and parser', () => {
  it('generates a valid .docx template with 5 synthetic questions that all parse cleanly', async () => {
    expect(QUESTION_IMPORT_DOCX_TEMPLATE_FILENAME).toBe(
      'vact-mau-nhap-cau-hoi.docx',
    );
    expect(QUESTION_IMPORT_DOCX_SAMPLE_ROWS).toHaveLength(5);

    const bytes = buildQuestionImportTemplateDocx();
    const entries = await readZipEntries(toArrayBuffer(bytes));
    expect(Array.from(entries.keys()).sort()).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'word/document.xml',
    ]);

    const result = await parseQuestionImportDocx(toArrayBuffer(bytes));
    expect(result.headerErrors).toEqual([]);
    expect(result.syntaxErrors).toEqual([]);
    expect(result.unknownHeaders).toEqual([]);
    expect(result.validCount).toBe(5);
    expect(result.invalidCount).toBe(0);
    expect(result.rows.map((r) => r.draft?.subjectCode)).toEqual([
      'vi',
      'en',
      'math',
      'sci',
      'math',
    ]);
    expect(result.rows[0]?.draft?.groupCode).toBe('NHOM-TV-01');
  });

  it('decompresses DEFLATE .docx, handles self-closing <w:del/>, <w:instrText/>, <w:rt/>, <w:t/>, nested <w:del>, <w:tab/>, <w:cr/>, NFD headers, and explanation guardrails', async () => {
    const docXml = wrapDocumentXml(`
      <w:p>
        <w:pPr><w:rPr><w:del w:id="1"/></w:rPr></w:pPr>
        <w:r><w:instrText xml:space="preserve"/></w:r>
        <w:r><w:t xml:space="preserve"/></w:r>
        <w:rt w:id="1"/>
        <w:r><w:t>${'Ca\u0302u'} 1: (Thông hiểu)</w:t></w:r>
        <w:del w:id="2"><w:del w:id="3"><w:r><w:delText>NESTED</w:delText></w:r></w:del><w:r><w:t>SHOULD_DROP</w:t></w:r></w:del>
        <w:r><w:instrText> PAGE </w:instrText></w:r>
        <w:rt><w:r><w:t>RUBY</w:t></w:r></w:rt>
        <w:br/>
        <w:r><w:t>Phần:</w:t><w:tab/><w:t>toán</w:t></w:r>
        <w:cr/>
        <w:r><w:t>Chuyên đề: Hình học</w:t></w:r>
        <w:br/>
        <w:r><w:t>Nội dung: Dòng 1 &amp; &lt;x&gt;</w:t></w:r>
        <w:br/>
        <w:r><w:t>Dòng 2</w:t></w:r>
        <w:br/>
        <w:r><w:t>A) 3</w:t></w:r>
        <w:br/>
        <w:r><w:t>B) 4</w:t></w:r>
        <w:br/>
        <w:r><w:t>Đáp án đúng: B</w:t></w:r>
        <w:br/>
        <w:r><w:t>Giải thích: Bước 1: tính toán.</w:t></w:r>
        <w:br/>
        <w:r><w:t>a) Xét trường hợp 1.</w:t></w:r>
        <w:br/>
        <w:r><w:t>câu 2 - không tách câu mới ở đây.</w:t></w:r>
      </w:p>
      <w:p/>
      ${p('Câu 2:')}
      ${p('Phần: khong_hop_le')}
      ${p('Chuyên đề: Văn')}
      ${p('Nội dung: Câu hỏi bị thiếu phương án B')}
      ${p('A. Chỉ có A')}
      ${p('Đáp án: C')}
    `);

    const zipBytes = await buildDeflatedDocx([
      {
        name: '_rels/.rels',
        data: utf8Encode(
          '<r:Relationships xmlns:r="http://schemas.openxmlformats.org/package/2006/relationships"><r:Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="./word/custom.xml"/></r:Relationships>',
        ),
      },
      { name: 'word/custom.xml', data: utf8Encode(docXml) },
    ]);

    const result = await parseQuestionImportDocx(toArrayBuffer(zipBytes));
    expect(result.headerErrors).toEqual([]);
    expect(result.syntaxErrors).toEqual([]);
    expect(result.validCount).toBe(1);
    expect(result.invalidCount).toBe(1);
    expect(result.rows[0]?.rowNumber).toBe(1);
    expect(result.rows[0]?.draft).toMatchObject({
      subjectCode: 'math',
      topicLabel: 'Hình học',
      content: 'Dòng 1 & <x>\nDòng 2',
      options: ['3', '4'],
      correctOptionIndex: 2,
      explanation:
        'Bước 1: tính toán.\na) Xét trường hợp 1.\ncâu 2 - không tách câu mới ở đây.',
    });
    expect(result.rows[1]?.rowNumber).toBe(2);
    expect(result.rows[1]?.issues.map((i) => i.field)).toEqual([
      'phan',
      'phuong_an_b',
    ]);
  });

  it('allocates unique int32-safe rowNumbers for duplicate, zero, and huge question numbers', async () => {
    const mkQuestion = (header: string) =>
      [
        p(header),
        p('Phần: math'),
        p('Chuyên đề: Số học'),
        p(`Nội dung: ${header}`),
        p('A. 1'),
        p('B. 2'),
        p('Đáp án: A'),
      ].join('');

    const docXml = wrapDocumentXml(
      mkQuestion('Câu 3:') +
        mkQuestion('Câu 2:') +
        mkQuestion('Câu 3:') +
        mkQuestion('Câu 0:') +
        mkQuestion('Câu 9999999999:'),
    );

    const bytes = buildZipArchive([
      { name: 'word/document.xml', data: utf8Encode(docXml) },
    ]);
    const result = await parseQuestionImportDocx(toArrayBuffer(bytes));
    expect(result.validCount).toBe(5);
    const nums = result.rows.map((r) => r.rowNumber);
    expect(new Set(nums).size).toBe(5);
    expect(nums.every((n) => n >= 1 && n <= 2_147_483_647)).toBe(true);
  });

  it('skips metadata tables before the question table and handles nested tables and <w:tblPr>/<w:tblGrid>', async () => {
    const cell = (inner: string) => `<w:tc>${inner}</w:tc>`;
    const row = (cells: string[]) => `<w:tr>${cells.map(cell).join('')}</w:tr>`;
    const docXml = wrapDocumentXml(`
      <w:tbl/>
      <w:tbl>
        ${row([p('Môn'), p('Chuyên đề'), p('Thời gian')])}
        ${row([p('Tổng hợp'), p('Đề mẫu'), p('150 phút')])}
      </w:tbl>
      <w:tbl>
        <w:tblPr/><w:tblGrid/>
        <w:tr/>
        ${row([p('phan'), p('chuyen_de'), p('noi_dung'), p('phuong_an_a'), p('phuong_an_b'), p('dap_an')])}
        ${row([p('en'), p('Vocabulary'), `${p('Pick the synonym')}<w:tbl>${row([p('inner')])}</w:tbl>`, p('big'), p('tiny'), p('A')])}
        ${row([p('invalid_sub'), p('Grammar'), p('Broken row'), p('x'), p('y'), p('D'), p('extra')])}
      </w:tbl>
    `);

    const bytes = buildZipArchive([
      { name: 'word/document.xml', data: utf8Encode(docXml) },
    ]);
    const result = await parseQuestionImportDocx(toArrayBuffer(bytes));
    expect(result.headerErrors).toEqual([]);
    expect(result.validCount).toBe(1);
    expect(result.invalidCount).toBe(1);
    expect(result.rows[0]?.draft).toMatchObject({
      subjectCode: 'en',
      topicLabel: 'Vocabulary',
      options: ['big', 'tiny'],
      correctOptionIndex: 1,
    });
    expect(result.rows[1]?.issues.map((i) => i.field)).toEqual([
      'phan',
      'dap_an',
      'row',
    ]);
  });

  it('rejects unstructured prose, corrupt ZIPs, missing/external/traversal document targets, and enforces exact maxRows boundary', async () => {
    const proseBytes = buildZipArchive([
      {
        name: 'word/document.xml',
        data: utf8Encode(
          wrapDocumentXml(p('Đây chỉ là đoạn văn bình thường.')),
        ),
      },
    ]);
    const proseRes = await parseQuestionImportDocx(toArrayBuffer(proseBytes));
    expect(proseRes.headerErrors[0]).toContain('Không tìm thấy câu hỏi hợp lệ');

    const corrupt = await parseQuestionImportDocx(
      toArrayBuffer(utf8Encode('not a docx')),
    );
    expect(corrupt.syntaxErrors[0]).toContain('ZIP/OOXML');

    const missingTarget = buildZipArchive([
      {
        name: '_rels/.rels',
        data: utf8Encode(
          '<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/missing.xml"/></Relationships>',
        ),
      },
      {
        name: 'word/document.xml',
        data: utf8Encode(wrapDocumentXml(p('ignored'))),
      },
    ]);
    const missingRes = await parseQuestionImportDocx(
      toArrayBuffer(missingTarget),
    );
    expect(missingRes.headerErrors[0]).toContain('missing.xml');

    const noOfficeRel = buildZipArchive([
      { name: '_rels/.rels', data: utf8Encode('<Relationships/>') },
    ]);
    const noOfficeRes = await parseQuestionImportDocx(
      toArrayBuffer(noOfficeRel),
    );
    expect(noOfficeRes.headerErrors[0]).toContain('_rels/.rels');

    const externalRel = buildZipArchive([
      {
        name: '_rels/.rels',
        data: utf8Encode(
          '<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" TargetMode="External" Target="https://evil.example/doc.xml"/></Relationships>',
        ),
      },
    ]);
    const extRes = await parseQuestionImportDocx(toArrayBuffer(externalRel));
    expect(extRes.headerErrors[0]).toContain('_rels/.rels');

    const escapeRel = buildZipArchive([
      {
        name: '_rels/.rels',
        data: utf8Encode(
          '<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="../outside.xml"/></Relationships>',
        ),
      },
    ]);
    const escapeRes = await parseQuestionImportDocx(toArrayBuffer(escapeRel));
    expect(escapeRes.headerErrors[0]).toContain('../outside.xml');

    const templateBytes = buildQuestionImportTemplateDocx();
    const exactOk = await parseQuestionImportDocx(
      toArrayBuffer(templateBytes),
      { maxRows: 5 },
    );
    expect(exactOk.headerErrors).toEqual([]);
    expect(exactOk.validCount).toBe(5);

    const capped = await parseQuestionImportDocx(toArrayBuffer(templateBytes), {
      maxRows: 4,
    });
    expect(capped.headerErrors[0]).toContain('vượt quá giới hạn');

    const metaPlusOverflow = buildZipArchive([
      {
        name: 'word/document.xml',
        data: utf8Encode(
          wrapDocumentXml(`
            <w:tbl><w:tr><w:tc>${p('Môn')}</w:tc><w:tc>${p('Chuyên đề')}</w:tc></w:tr></w:tbl>
            ${p('CÂU SỐ 1:')}
            ${p('Phần: math')}
            ${p('Chuyên đề: Đại số')}
            ${p('Nội dung: Q1')}
            ${p('A. 1')}
            ${p('B. 2')}
            ${p('Đáp án: A')}
            ${p('Câu 2:')}
            ${p('Phần: math')}
            ${p('Chuyên đề: Đại số')}
            ${p('Nội dung: Q2')}
            ${p('A. 1')}
            ${p('B. 2')}
            ${p('Đáp án: B')}
          `),
        ),
      },
    ]);
    const metaOverflowRes = await parseQuestionImportDocx(
      toArrayBuffer(metaPlusOverflow),
      { maxRows: 1 },
    );
    expect(metaOverflowRes.headerErrors[0]).toContain('vượt quá giới hạn');
  });
});
