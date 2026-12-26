/**
 * Zero-dependency browser OOXML ZIP reader/writer (T028.6 / T028.7).
 * Uses the native Web `DecompressionStream('deflate-raw')` API so Excel
 * (.xlsx) and Word (.docx) files are parsed entirely in the browser with no
 * third-party archive dependencies and strict ZIP-bomb / path-traversal guards.
 */

export type ZipReadOptions = {
  maxEntries?: number;
  maxEntryBytes?: number;
  maxTotalBytes?: number;
};

export const DEFAULT_MAX_ZIP_ENTRIES = 200;
export const DEFAULT_MAX_ZIP_ENTRY_BYTES = 5 * 1024 * 1024;
export const DEFAULT_MAX_ZIP_TOTAL_BYTES = 10 * 1024 * 1024;

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_DIR_SIGNATURE = 0x02014b50;
const LOCAL_FILE_SIGNATURE = 0x04034b50;

const CRC32_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i += 1) {
  let c = i;
  for (let bit = 0; bit < 8; bit += 1) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC32_TABLE[i] = c >>> 0;
}

export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ data[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

const textDecoder = new TextDecoder('utf-8', { fatal: false });
const textEncoder = new TextEncoder();

export function utf8Encode(text: string): Uint8Array {
  return textEncoder.encode(text);
}

export function utf8Decode(bytes: Uint8Array): string {
  return textDecoder.decode(bytes);
}

const ZIP64_MAX_UINT16 = 0xffff;
const ZIP64_MAX_UINT32 = 0xffffffff;

function normalizeZipPath(name: string): string {
  if (name.includes('\0')) {
    throw new Error(
      `Đường dẫn bên trong tệp nén chứa ký tự không hợp lệ: "${name}".`,
    );
  }
  const normalized = name.replace(/\\/g, '/');
  if (
    !normalized ||
    normalized.startsWith('/') ||
    /^[a-zA-Z]:/.test(normalized) ||
    normalized
      .split('/')
      .some((part) => part === '' || part === '.' || part === '..')
  ) {
    throw new Error(`Đường dẫn bên trong tệp nén không hợp lệ: "${name}".`);
  }
  return normalized;
}

function findEocdOffset(view: DataView): number {
  const minOffset = Math.max(0, view.byteLength - 22 - 65535);
  for (let offset = view.byteLength - 22; offset >= minOffset; offset -= 1) {
    if (view.getUint32(offset, true) === EOCD_SIGNATURE) {
      const commentLen = view.getUint16(offset + 20, true);
      if (offset + 22 + commentLen === view.byteLength) {
        return offset;
      }
    }
  }
  return -1;
}

async function inflateRawWithLimit(
  compressed: Uint8Array,
  maxBytes: number,
): Promise<Uint8Array> {
  if (typeof DecompressionStream !== 'function') {
    throw new Error(
      'Trình duyệt hiện tại không hỗ trợ giải nén DEFLATE (DecompressionStream).',
    );
  }

  const stream = new DecompressionStream('deflate-raw');
  const writer = stream.writable.getWriter();
  const copy = new Uint8Array(compressed.byteLength);
  copy.set(compressed);
  const writePromise = writer
    .write(copy)
    .then(() => writer.close())
    .catch(() => {
      // Write may reject if the reader cancelled early on size overflow or corrupt stream.
    })
    .finally(() => {
      try {
        writer.releaseLock();
      } catch {
        // Ignore if already released/aborted.
      }
    });

  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error(
          'Nội dung sau khi giải nén vượt quá giới hạn an toàn cho phép.',
        );
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
    await writePromise;
  }

  const result = new Uint8Array(total);
  let pos = 0;
  for (const chunk of chunks) {
    result.set(chunk, pos);
    pos += chunk.byteLength;
  }
  return result;
}

/**
 * Extracts entries from a standard ZIP/OOXML buffer using central directory
 * headers, enforcing entry count, per-entry byte, and total byte limits.
 */
export async function readZipEntries(
  buffer: ArrayBuffer,
  options?: ZipReadOptions,
): Promise<Map<string, Uint8Array>> {
  const maxEntries = options?.maxEntries ?? DEFAULT_MAX_ZIP_ENTRIES;
  const maxEntryBytes = options?.maxEntryBytes ?? DEFAULT_MAX_ZIP_ENTRY_BYTES;
  const maxTotalBytes = options?.maxTotalBytes ?? DEFAULT_MAX_ZIP_TOTAL_BYTES;

  const bytes = new Uint8Array(buffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocdOffset = findEocdOffset(view);
  if (eocdOffset < 0) {
    throw new Error('Tệp không phải định dạng ZIP/OOXML (.xlsx/.docx) hợp lệ.');
  }

  const diskNumber = view.getUint16(eocdOffset + 4, true);
  const centralDirDisk = view.getUint16(eocdOffset + 6, true);
  const entriesOnDisk = view.getUint16(eocdOffset + 8, true);
  const entryCount = view.getUint16(eocdOffset + 10, true);
  const centralDirSize = view.getUint32(eocdOffset + 12, true);
  const centralDirOffset = view.getUint32(eocdOffset + 16, true);

  if (
    entryCount === ZIP64_MAX_UINT16 ||
    centralDirSize === ZIP64_MAX_UINT32 ||
    centralDirOffset === ZIP64_MAX_UINT32
  ) {
    throw new Error('Không hỗ trợ định dạng tệp nén ZIP64.');
  }
  if (
    diskNumber !== 0 ||
    centralDirDisk !== 0 ||
    entriesOnDisk !== entryCount
  ) {
    throw new Error('Không hỗ trợ tệp nén chia nhiều phần (multi-disk ZIP).');
  }
  if (entryCount > maxEntries) {
    throw new Error(
      `Tệp nén có ${entryCount} mục, vượt quá giới hạn ${maxEntries} mục cho phép.`,
    );
  }
  const centralDirEnd = centralDirOffset + centralDirSize;
  if (centralDirEnd > eocdOffset) {
    throw new Error('Cấu trúc danh mục tệp nén bị hỏng.');
  }

  const entries = new Map<string, Uint8Array>();
  let cursor = centralDirOffset;
  let totalBytes = 0;

  for (let i = 0; i < entryCount; i += 1) {
    if (cursor + 46 > centralDirEnd) {
      throw new Error('Cấu trúc danh mục tệp nén không đầy đủ.');
    }
    if (view.getUint32(cursor, true) !== CENTRAL_DIR_SIGNATURE) {
      throw new Error('Chữ ký mục trong tệp nén không hợp lệ.');
    }

    const flags = view.getUint16(cursor + 8, true);
    if (flags & 0x01) {
      throw new Error('Không hỗ trợ tệp được mã hóa hoặc đặt mật khẩu.');
    }

    const method = view.getUint16(cursor + 10, true);
    const expectedCrc = view.getUint32(cursor + 16, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const fileNameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    if (
      compressedSize === ZIP64_MAX_UINT32 ||
      uncompressedSize === ZIP64_MAX_UINT32 ||
      localHeaderOffset === ZIP64_MAX_UINT32
    ) {
      throw new Error('Không hỗ trợ mục ZIP64 trong tệp nén.');
    }

    if (cursor + 46 + fileNameLen + extraLen + commentLen > centralDirEnd) {
      throw new Error('Dữ liệu tên tệp trong ZIP bị cắt cụt.');
    }

    const rawName = utf8Decode(
      bytes.subarray(cursor + 46, cursor + 46 + fileNameLen),
    );
    cursor += 46 + fileNameLen + extraLen + commentLen;

    if (rawName.endsWith('/')) continue;
    const safeName = normalizeZipPath(rawName);
    if (entries.has(safeName)) {
      throw new Error(`Tệp nén chứa mục trùng lặp: "${safeName}".`);
    }

    if (uncompressedSize > maxEntryBytes) {
      throw new Error(
        `Mục "${safeName}" vượt quá giới hạn dung lượng sau giải nén.`,
      );
    }

    if (localHeaderOffset + 30 > centralDirOffset) {
      throw new Error(`Không tìm thấy tiêu đề tệp cho "${safeName}".`);
    }
    if (view.getUint32(localHeaderOffset, true) !== LOCAL_FILE_SIGNATURE) {
      throw new Error(`Tiêu đề tệp nén không hợp lệ cho "${safeName}".`);
    }

    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > centralDirOffset) {
      throw new Error(`Dữ liệu tệp bị cắt cụt cho "${safeName}".`);
    }

    const compressedSlice = bytes.subarray(dataStart, dataEnd);
    let data: Uint8Array;
    if (method === 0) {
      if (compressedSize !== uncompressedSize) {
        throw new Error(
          `Kích thước mục không nén "${safeName}" không nhất quán.`,
        );
      }
      if (compressedSlice.byteLength > maxEntryBytes) {
        throw new Error(
          `Mục "${safeName}" vượt quá giới hạn dung lượng cho phép.`,
        );
      }
      data = compressedSlice.slice();
    } else if (method === 8) {
      const remainingBudget = maxTotalBytes - totalBytes;
      const entryLimit = Math.min(maxEntryBytes, remainingBudget);
      data = await inflateRawWithLimit(compressedSlice, entryLimit);
    } else {
      throw new Error(
        `Không hỗ trợ phương thức nén #${method} trong tệp "${safeName}".`,
      );
    }

    if (crc32(data) !== expectedCrc) {
      throw new Error(`Dữ liệu mục "${safeName}" bị hỏng (sai mã CRC-32).`);
    }

    totalBytes += data.byteLength;
    if (totalBytes > maxTotalBytes) {
      throw new Error(
        'Tổng dung lượng tệp sau khi giải nén vượt quá giới hạn an toàn.',
      );
    }

    entries.set(safeName, data);
  }

  return entries;
}

/**
 * Builds a valid STORE-mode ZIP archive (compression method 0) with CRC-32,
 * local headers, central directory, and EOCD for generating .xlsx/.docx templates.
 */
export function buildZipArchive(
  entries: ReadonlyArray<{ name: string; data: Uint8Array }>,
): Uint8Array {
  if (entries.length >= ZIP64_MAX_UINT16) {
    throw new Error('Số lượng mục vượt quá giới hạn định dạng ZIP chuẩn.');
  }
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = utf8Encode(normalizeZipPath(entry.name));
    const data = entry.data;
    const checksum = crc32(data);

    const localHeader = new Uint8Array(30 + nameBytes.byteLength);
    const localView = new DataView(localHeader.buffer);
    localView.setUint32(0, LOCAL_FILE_SIGNATURE, true);
    localView.setUint16(4, 20, true); // version needed
    localView.setUint16(6, 0x0800, true); // UTF-8 filename flag
    localView.setUint16(8, 0, true); // STORE
    localView.setUint16(10, 0, true);
    localView.setUint16(12, 0x5421, true);
    localView.setUint32(14, checksum, true);
    localView.setUint32(18, data.byteLength, true);
    localView.setUint32(22, data.byteLength, true);
    localView.setUint16(26, nameBytes.byteLength, true);
    localView.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    const centralHeader = new Uint8Array(46 + nameBytes.byteLength);
    const centralView = new DataView(centralHeader.buffer);
    centralView.setUint32(0, CENTRAL_DIR_SIGNATURE, true);
    centralView.setUint16(4, 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint16(8, 0x0800, true);
    centralView.setUint16(10, 0, true);
    centralView.setUint16(12, 0, true);
    centralView.setUint16(14, 0x5421, true);
    centralView.setUint32(16, checksum, true);
    centralView.setUint32(20, data.byteLength, true);
    centralView.setUint32(24, data.byteLength, true);
    centralView.setUint16(28, nameBytes.byteLength, true);
    centralView.setUint16(30, 0, true);
    centralView.setUint16(32, 0, true);
    centralView.setUint16(34, 0, true);
    centralView.setUint16(36, 0, true);
    centralView.setUint32(38, 0, true);
    centralView.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    localParts.push(localHeader, data);
    centralParts.push(centralHeader);
    offset += localHeader.byteLength + data.byteLength;
  }

  let centralSize = 0;
  for (const part of centralParts) centralSize += part.byteLength;

  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  eocdView.setUint32(0, EOCD_SIGNATURE, true);
  eocdView.setUint16(4, 0, true);
  eocdView.setUint16(6, 0, true);
  eocdView.setUint16(8, entries.length, true);
  eocdView.setUint16(10, entries.length, true);
  eocdView.setUint32(12, centralSize, true);
  eocdView.setUint32(16, offset, true);
  eocdView.setUint16(20, 0, true);

  const totalLength = offset + centralSize + eocd.byteLength;
  const archive = new Uint8Array(totalLength);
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

function isValidXmlCodePoint(codePoint: number): boolean {
  return (
    codePoint === 0x09 ||
    codePoint === 0x0a ||
    codePoint === 0x0d ||
    (codePoint >= 0x20 && codePoint <= 0xd7ff) ||
    (codePoint >= 0xe000 && codePoint <= 0xfffd) ||
    (codePoint >= 0x10000 && codePoint <= 0x10ffff)
  );
}

export function escapeXmlText(text: string): string {
  // Strip XML 1.0 illegal control characters before escaping.
  const sanitized = text.replace(
    // eslint-disable-next-line no-control-regex
    /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g,
    '',
  );
  return sanitized
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function decodeXmlEntities(text: string): string {
  return text.replace(
    /&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/g,
    (match, entity: string) => {
      switch (entity) {
        case 'amp':
          return '&';
        case 'lt':
          return '<';
        case 'gt':
          return '>';
        case 'quot':
          return '"';
        case 'apos':
          return "'";
        default: {
          const codePoint = entity.startsWith('#x')
            ? Number.parseInt(entity.slice(2), 16)
            : Number.parseInt(entity.slice(1), 10);
          if (Number.isInteger(codePoint) && isValidXmlCodePoint(codePoint)) {
            return String.fromCodePoint(codePoint);
          }
          return '';
        }
      }
    },
  );
}
