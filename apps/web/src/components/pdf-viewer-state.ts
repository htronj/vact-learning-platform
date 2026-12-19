import type { getDocument } from 'pdfjs-dist';

type DocumentInitParameters = NonNullable<Parameters<typeof getDocument>[0]>;

export const minZoom = 0.5;
export const maxZoom = 3;
const zoomStep = 0.25;

export function documentOptions(url: string) {
  const source: DocumentInitParameters = {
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
  };
  return source;
}

export function clampPage(page: number, total: number) {
  return Math.min(Math.max(1, Math.trunc(page) || 1), total);
}

export function nextZoom(scale: number) {
  return Math.min(
    maxZoom,
    Math.max(minZoom, (Math.floor(scale / zoomStep) + 1) * zoomStep),
  );
}

export function prevZoom(scale: number) {
  return Math.max(
    minZoom,
    Math.min(maxZoom, (Math.ceil(scale / zoomStep) - 1) * zoomStep),
  );
}

export function fitScale(pageWidth: number, containerWidth: number) {
  return pageWidth > 0 && containerWidth > 0 ? containerWidth / pageWidth : 1;
}

export function changedFitWidth(clientWidth: number, previousWidth: number) {
  const width = Math.floor(clientWidth);
  return width === previousWidth ? undefined : width;
}

type ScrollBounds = Pick<
  HTMLElement,
  'scrollWidth' | 'clientWidth' | 'scrollTop' | 'scrollHeight' | 'clientHeight'
>;

export function shouldTurnPage(
  key: string,
  scroll: ScrollBounds | undefined,
  fromInput: boolean,
) {
  if (fromInput) return false;

  switch (key) {
    case 'ArrowLeft':
    case 'ArrowRight':
      return !scroll || scroll.scrollWidth <= scroll.clientWidth;
    case 'PageUp':
      return !scroll || scroll.scrollTop <= 0;
    case 'PageDown':
      // Scroll offsets can be fractional while the dimensions are integers.
      return (
        !scroll ||
        scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop <= 1
      );
    default:
      return false;
  }
}

export function errorMessage(error: unknown) {
  const name =
    typeof error === 'object' && error !== null && 'name' in error
      ? error.name
      : undefined;
  switch (name) {
    case 'PasswordException':
      return 'PDF có mật khẩu, không xem được.';
    case 'InvalidPDFException':
      return 'Tệp PDF bị hỏng hoặc không hợp lệ.';
    case 'ResponseException':
    default:
      return 'Không tải được PDF. Liên kết có thể đã hết hạn.';
  }
}
