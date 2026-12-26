import { buildQuestionImportTemplateCsv } from '@vact/contracts';
import { describe, expect, it } from 'vitest';
import {
  buildZipArchive,
  crc32,
  decodeXmlEntities,
  readZipEntries,
  utf8Encode,
} from './ooxml-zip';
import { parseQuestionImportCsv } from './question-import-csv';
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

async function buildDeflatedZip(
  entries: ReadonlyArray<{
    name: string;
    data: Uint8Array;
    flags?: number;
    crcOverride?: number;
    rawNameOverride?: string;
    comment?: Uint8Array;
  }>,
): Promise<Uint8Array> {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = utf8Encode(entry.rawNameOverride ?? entry.name);
    const compressed = await deflateRaw(entry.data);
    const checksum = entry.crcOverride ?? crc32(entry.data);
    const flags = entry.flags ?? 0x0800;

    const localHeader = new Uint8Array(30 + nameBytes.byteLength);
    const localView = new DataView(localHeader.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint16(6, flags, true);
    localView.setUint16(8, 8, true); // DEFLATE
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
    centralView.setUint16(8, flags, true);
    centralView.setUint16(10, 8, true); // DEFLATE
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

  const comment = entries[0]?.comment ?? new Uint8Array(0);
  const eocd = new Uint8Array(22 + comment.byteLength);
  const eocdView = new DataView(eocd.buffer);
  eocdView.setUint32(0, 0x06054b50, true);
  eocdView.setUint16(8, entries.length, true);
  eocdView.setUint16(10, entries.length, true);
  eocdView.setUint32(12, centralSize, true);
  eocdView.setUint32(16, offset, true);
  eocdView.setUint16(20, comment.byteLength, true);
  eocd.set(comment, 22);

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

describe('T028.6 browser XLSX template and parser', () => {
  it('generates a valid minimal OOXML .xlsx template with records identical to CSV', async () => {
    expect(QUESTION_IMPORT_XLSX_TEMPLATE_FILENAME).toBe(
      'vact-mau-nhap-cau-hoi.xlsx',
    );
    const xlsxBytes = buildQuestionImportTemplateXlsx();
    const entries = await readZipEntries(toArrayBuffer(xlsxBytes));
    expect(Array.from(entries.keys()).sort()).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'xl/_rels/workbook.xml.rels',
      'xl/workbook.xml',
      'xl/worksheets/sheet1.xml',
    ]);

    const xlsxResult = await parseQuestionImportXlsx(toArrayBuffer(xlsxBytes));
    const csvResult = parseQuestionImportCsv(
      buildQuestionImportTemplateCsv({ includeBom: true }),
    );

    expect(xlsxResult.headerErrors).toEqual([]);
    expect(xlsxResult.syntaxErrors).toEqual([]);
    expect(xlsxResult.unknownHeaders).toEqual([]);
    expect(xlsxResult.validCount).toBe(csvResult.validCount);
    expect(xlsxResult.invalidCount).toBe(csvResult.invalidCount);
    expect(xlsxResult.rows).toEqual(csvResult.rows);
  });

  it('decompresses DEFLATE entries, resolves non-sheet1 visible sheets via workbook.xml, handles <si/>, <rPh>, self-closing <row/>, single quotes, and past-Z columns', async () => {
    const workbookXml = `<?xml version="1.0" encoding="UTF-8"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:ns="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Hidden" sheetId="1" state="hidden" ns:id="rId1"/>
    <sheet name="Data" sheetId="2" ns:id='rId2'/>
  </sheets>
</workbook>`;

    const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="./worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="customStrings.xml"/>
</Relationships>`;

    const sharedStringsXml = `<?xml version="1.0" encoding="UTF-8"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <si><t>phan</t></si>
  <si/>
  <si><t>chuyen_de</t></si>
  <si><t>noi_dung</t></si>
  <si><t>phuong_an_a</t></si>
  <si><t>phuong_an_b</t></si>
  <si><t>dap_an</t></si>
  <si><t>math</t></si>
  <si><r><t xml:space="preserve">Đại </t></r><r><t>số</t></r><rPh sb="0" eb="1"><t>HINT</t></rPh></si>
  <si><t>Tính $2 + 3$ &amp; &lt;tag&gt;</t></si>
  <si><t>sai_mon</t></si>
</sst>`;

    const sheet2Xml = `<?xml version="1.0" encoding="UTF-8"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <rowBreaks count="0"/>
  <sheetData>
    <row r='1'>
      <c r="A1" t="s"><v>0</v></c>
      <c r="B1" t="s"><v>2</v></c>
      <c r="C1" t="s"><v>3</v></c>
      <c r="D1" t="s"><v>4</v></c>
      <c r="E1" t="s"><v>5</v></c>
      <c r="F1" t="s"><v>6</v></c>
      <c r="AA1" t="inlineStr"><is><t>unknown_col</t></is></c>
    </row>
    <row r="2">
      <c r="A2" t="s"><v>7</v></c>
      <c r="B2" t="s"><v>8</v></c>
      <c r="C2" t="s"><v>9</v></c>
      <c r="D2"><v>4</v></c>
      <c r="E2" t="str"><v>5</v></c>
      <c r="F2"><v>2</v></c>
      <c r="G2" t="b"/>
    </row>
    <row r="3"/>
    <row r="4">
      <c r="A4" t="s"><v>10</v></c>
      <c r="B4" t="s"><v>8</v></c>
      <c r="C4" t="s"><v>9</v></c>
      <c r="F4" t="inlineStr"><is><t>D</t></is></c>
      <c r="AB4" t="inlineStr"><is><t>extra</t></is></c>
    </row>
  </sheetData>
</worksheet>`;

    const zipBytes = await buildDeflatedZip([
      { name: 'xl/workbook.xml', data: utf8Encode(workbookXml) },
      {
        name: 'xl/_rels/workbook.xml.rels',
        data: utf8Encode(workbookRelsXml),
      },
      { name: 'xl/customStrings.xml', data: utf8Encode(sharedStringsXml) },
      { name: 'xl/worksheets/sheet1.xml', data: utf8Encode('<worksheet/>') },
      { name: 'xl/worksheets/sheet2.xml', data: utf8Encode(sheet2Xml) },
    ]);

    const result = await parseQuestionImportXlsx(toArrayBuffer(zipBytes));
    expect(result.headerErrors).toEqual([]);
    expect(result.syntaxErrors).toEqual([]);
    expect(result.unknownHeaders).toEqual(['unknown_col']);
    expect(result.validCount).toBe(1);
    expect(result.invalidCount).toBe(1);
    expect(result.rows[0]?.rowNumber).toBe(2);
    expect(result.rows[0]?.draft).toMatchObject({
      subjectCode: 'math',
      topicLabel: 'Đại số',
      content: 'Tính $2 + 3$ & <tag>',
      options: ['4', '5'],
      correctOptionIndex: 2,
    });
    expect(result.rows[1]?.rowNumber).toBe(4);
    expect(result.rows[1]?.issues.map((i) => i.field)).toEqual([
      'phan',
      'phuong_an_a',
      'phuong_an_b',
      'row',
    ]);
  });

  it('rejects missing declared sheet targets, maxRows overflow, bad XML entities, corrupt CRC, encryption, and ZIP bombs', async () => {
    expect(decodeXmlEntities('&amp;lt; &#0; &#xD800; &#x41;')).toBe('&lt;   A');

    const missingTargetZip = buildZipArchive([
      {
        name: 'xl/workbook.xml',
        data: utf8Encode(
          '<workbook><sheets><sheet name="S" sheetId="1" r:id="rId9"/></sheets></workbook>',
        ),
      },
      {
        name: 'xl/_rels/workbook.xml.rels',
        data: utf8Encode('<Relationships/>'),
      },
      { name: 'xl/worksheets/sheet1.xml', data: utf8Encode('<worksheet/>') },
    ]);
    const missingRes = await parseQuestionImportXlsx(
      toArrayBuffer(missingTargetZip),
    );
    expect(missingRes.headerErrors[0]).toContain('workbook.xml');

    const templateBytes = buildQuestionImportTemplateXlsx();
    const capped = await parseQuestionImportXlsx(toArrayBuffer(templateBytes), {
      maxRows: 2,
    });
    expect(capped.headerErrors[0]).toContain('vượt quá giới hạn');

    const badCrc = await buildDeflatedZip([
      {
        name: 'a.txt',
        data: utf8Encode('hello world'),
        crcOverride: 0x12345678,
      },
    ]);
    await expect(readZipEntries(toArrayBuffer(badCrc))).rejects.toThrow(
      'CRC-32',
    );

    const encrypted = await buildDeflatedZip([
      { name: 'a.txt', data: utf8Encode('secret'), flags: 0x0801 },
    ]);
    await expect(readZipEntries(toArrayBuffer(encrypted))).rejects.toThrow(
      'mã hóa',
    );

    const traversal = await buildDeflatedZip([
      {
        name: 'a.txt',
        data: utf8Encode('x'),
        rawNameOverride: '../evil.xml',
      },
    ]);
    await expect(readZipEntries(toArrayBuffer(traversal))).rejects.toThrow(
      'không hợp lệ',
    );

    const bomb = await buildDeflatedZip([
      { name: 'big.xml', data: new Uint8Array(4096) },
    ]);
    await expect(
      readZipEntries(toArrayBuffer(bomb), { maxEntryBytes: 512 }),
    ).rejects.toThrow('vượt quá giới hạn');

    const fakeCommentZip = await buildDeflatedZip([
      {
        name: 'ok.txt',
        data: utf8Encode('ok'),
        comment: new Uint8Array([0x50, 0x4b, 0x05, 0x06, 0x00, 0x00]),
      },
    ]);
    const commentEntries = await readZipEntries(toArrayBuffer(fakeCommentZip));
    expect(commentEntries.has('ok.txt')).toBe(true);

    const corrupt = await parseQuestionImportXlsx(
      toArrayBuffer(utf8Encode('not a zip file')),
    );
    expect(corrupt.syntaxErrors[0]).toContain('ZIP/OOXML');

    const emptyZip = buildZipArchive([
      { name: 'hello.txt', data: utf8Encode('hi') },
    ]);
    const missingSheet = await parseQuestionImportXlsx(toArrayBuffer(emptyZip));
    expect(missingSheet.headerErrors[0]).toContain('trang tính đầu tiên');
  });
});
