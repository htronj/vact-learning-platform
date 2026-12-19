import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { PdfViewer } from './pdf-viewer';
import {
  changedFitWidth,
  clampPage,
  documentOptions,
  errorMessage,
  fitScale,
  nextZoom,
  prevZoom,
  shouldTurnPage,
} from './pdf-viewer-state';

vi.mock('pdfjs-dist', () => {
  throw new Error('PDF.js must not load during SSR');
});

describe('PDF viewer state', () => {
  it('clamps a page to the document bounds', () => {
    expect(clampPage(-5, 10)).toBe(1);
    expect(clampPage(12, 10)).toBe(10);
    expect(clampPage(3.5, 10)).toBe(3);
  });

  it('zooms by 25 percentage points within 50%–300%', () => {
    expect(nextZoom(1)).toBe(1.25);
    expect(prevZoom(1)).toBe(0.75);
    expect(nextZoom(3)).toBe(3);
    expect(prevZoom(0.5)).toBe(0.5);
    expect(nextZoom(0.62)).toBe(0.75);
    expect(prevZoom(3.5)).toBe(3);
  });

  it('fits the page to the available width', () => {
    expect(fitScale(600, 300)).toBe(0.5);
    expect(fitScale(200, 320)).toBe(1.6);
    expect(fitScale(600, 0)).toBe(1);
  });

  it('rounds down resize measurements and ignores unchanged widths', () => {
    expect(changedFitWidth(320.9, 319)).toBe(320);
    expect(changedFitWidth(320.9, 320)).toBeUndefined();
    expect(changedFitWidth(0, 320)).toBe(0);
    expect(changedFitWidth(0, 0)).toBeUndefined();
  });

  it('uses local PDF.js data and fetches the PDF without credentials or ranges', () => {
    const url = 'https://storage.example.test/sample.pdf';
    expect(documentOptions(url)).toEqual({
      url,
      enableXfa: false,
      disableRange: true,
      disableStream: true,
      withCredentials: false,
      wasmUrl: '/pdfjs/wasm/',
      standardFontDataUrl: '/pdfjs/standard_fonts/',
      cMapUrl: '/pdfjs/cmaps/',
      cMapPacked: true,
      iccUrl: '/pdfjs/iccs/',
    });
  });

  it('explains password-protected and invalid documents', () => {
    expect(errorMessage({ name: 'PasswordException' })).toBe(
      'PDF có mật khẩu, không xem được.',
    );
    expect(errorMessage({ name: 'InvalidPDFException' })).toBe(
      'Tệp PDF bị hỏng hoặc không hợp lệ.',
    );
  });

  it.each([
    { name: 'ResponseException' },
    new TypeError('Failed to fetch'),
    undefined,
  ])('uses the safe load error for %s', (error) => {
    expect(errorMessage(error)).toBe(
      'Không tải được PDF. Liên kết có thể đã hết hạn.',
    );
  });
});

describe('PDF viewer keyboard navigation', () => {
  const scroll = {
    scrollWidth: 320,
    clientWidth: 320,
    scrollTop: 100,
    scrollHeight: 800,
    clientHeight: 400,
  };

  it.each(['ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown'])(
    'leaves %s to the page input',
    (key) => {
      expect(shouldTurnPage(key, undefined, true)).toBe(false);
    },
  );

  it.each(['ArrowLeft', 'ArrowRight'])(
    'leaves %s to a horizontally scrollable page',
    (key) => {
      expect(shouldTurnPage(key, { ...scroll, scrollWidth: 640 }, false)).toBe(
        false,
      );
      expect(shouldTurnPage(key, scroll, false)).toBe(true);
    },
  );

  it('turns pages on PageUp and PageDown only at the matching edge', () => {
    const top = { ...scroll, scrollTop: 0 };
    const bottom = { ...scroll, scrollTop: 399.5 };

    expect(shouldTurnPage('PageUp', scroll, false)).toBe(false);
    expect(shouldTurnPage('PageDown', scroll, false)).toBe(false);
    expect(shouldTurnPage('PageUp', top, false)).toBe(true);
    expect(shouldTurnPage('PageDown', top, false)).toBe(false);
    expect(shouldTurnPage('PageUp', bottom, false)).toBe(false);
    expect(shouldTurnPage('PageDown', bottom, false)).toBe(true);
  });

  it('allows page shortcuts from the toolbar and ignores unrelated keys', () => {
    expect(shouldTurnPage('PageDown', undefined, false)).toBe(true);
    expect(shouldTurnPage('Escape', scroll, false)).toBe(false);
  });
});

describe('PdfViewer', () => {
  it('renders the loading status and accessible controls on the server', () => {
    const html = renderToStaticMarkup(
      <PdfViewer
        url="https://storage.example.test/sample.pdf"
        title="PDF mẫu"
      />,
    );

    expect(html).toMatch(/role="status">Đang tải PDF…<\/p>/);
    expect(html).toMatch(/<label[^>]*>Trang<input[^>]*type="number"/);
    for (const label of [
      'Trang trước',
      'Trang sau',
      'Thu nhỏ',
      'Phóng to',
      'Vừa chiều rộng',
    ]) {
      expect(html).toMatch(new RegExp(`aria-label="${label}"[^>]*disabled`));
    }
    expect(html).toContain('aria-live="polite"');
  });
});
