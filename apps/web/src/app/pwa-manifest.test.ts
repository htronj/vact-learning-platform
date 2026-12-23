import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, '..', '..');
const publicDir = resolve(webRoot, 'public');
const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

type ManifestIcon = {
  src: string;
  sizes: string;
  type: string;
  purpose?: string;
};

type WebManifest = {
  id: string;
  name: string;
  short_name: string;
  description: string;
  lang: string;
  dir: string;
  start_url: string;
  scope: string;
  display: string;
  background_color: string;
  theme_color: string;
  icons: ManifestIcon[];
};

function readPngDimensions(filePath: string): { width: number; height: number } {
  const bytes = readFileSync(filePath);
  expect(bytes.subarray(0, 8).equals(PNG_SIGNATURE)).toBe(true);
  // IHDR chunk starts at byte 8 (4-byte length + 4-byte "IHDR"), followed by width & height.
  expect(bytes.subarray(12, 16).toString('ascii')).toBe('IHDR');
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
  };
}

function resolvePublicAsset(href: string): string {
  expect(href.startsWith('/')).toBe(true);
  expect(href.startsWith('/api')).toBe(false);
  return resolve(publicDir, href.slice(1));
}

describe('PWA web manifest and icons (T084.1)', () => {
  it('links the web manifest, app icons, and theme metadata from index.html', () => {
    const html = readFileSync(resolve(webRoot, 'index.html'), 'utf8');

    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest" />');
    expect(html).toContain('href="/icons/vact-icon.svg"');
    expect(html).toContain('href="/icons/vact-icon-192.png"');
    expect(html).toContain('href="/icons/apple-touch-icon.png"');
    expect(html).toContain('name="theme-color"');
    expect(html).toContain('#1d4ed8');
    expect(html).toContain('#0b1120');

    const appleIconPath = resolvePublicAsset('/icons/apple-touch-icon.png');
    expect(existsSync(appleIconPath)).toBe(true);
    expect(readPngDimensions(appleIconPath)).toEqual({
      width: 180,
      height: 180,
    });
  });

  it('declares valid installable V-ACT metadata in manifest.webmanifest', () => {
    const manifestPath = resolve(publicDir, 'manifest.webmanifest');
    const manifest = JSON.parse(
      readFileSync(manifestPath, 'utf8'),
    ) as WebManifest;

    expect(manifest.id).toBe('/');
    expect(manifest.name).toBe('V-ACT Learning Platform');
    expect(manifest.short_name).toBe('V-ACT');
    expect(manifest.lang).toBe('vi');
    expect(manifest.start_url).toBe('/');
    expect(manifest.scope).toBe('/');
    expect(manifest.display).toBe('standalone');
    expect(manifest.theme_color).toBe('#1d4ed8');
    expect(manifest.background_color).toBe('#f6f8fb');
    expect(manifest.icons.length).toBeGreaterThanOrEqual(3);

    const has192 = manifest.icons.some(
      (icon) => icon.sizes === '192x192' && icon.type === 'image/png',
    );
    const has512 = manifest.icons.some(
      (icon) => icon.sizes === '512x512' && icon.type === 'image/png',
    );
    const hasMaskable = manifest.icons.some(
      (icon) => icon.purpose?.split(' ').includes('maskable'),
    );
    expect(has192).toBe(true);
    expect(has512).toBe(true);
    expect(hasMaskable).toBe(true);
  });

  it('ships valid, matching-dimension public icon files for every manifest entry', () => {
    const manifest = JSON.parse(
      readFileSync(resolve(publicDir, 'manifest.webmanifest'), 'utf8'),
    ) as WebManifest;

    for (const icon of manifest.icons) {
      const filePath = resolvePublicAsset(icon.src);
      expect(existsSync(filePath)).toBe(true);

      if (icon.type === 'image/png') {
        const [expectedWidth, expectedHeight] = icon.sizes
          .split('x')
          .map(Number);
        expect(readPngDimensions(filePath)).toEqual({
          width: expectedWidth,
          height: expectedHeight,
        });
      } else if (icon.type === 'image/svg+xml') {
        const svg = readFileSync(filePath, 'utf8');
        expect(svg).toContain('<svg');
        expect(svg).toContain('</svg>');
      }
    }
  });
});
