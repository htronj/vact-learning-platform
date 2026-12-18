import type { ResourceFileType } from '@vact/contracts';

export function sniffFileType(bytes: Uint8Array): ResourceFileType | undefined {
  const matches = (signature: readonly number[], offset = 0) =>
    signature.every((byte, index) => bytes[offset + index] === byte);

  if (matches([0x25, 0x50, 0x44, 0x46, 0x2d])) return 'application/pdf';
  if (matches([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return 'image/png';
  }
  if (matches([0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (
    matches([0x52, 0x49, 0x46, 0x46]) &&
    matches([0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return 'image/webp';
  }
  return undefined;
}
